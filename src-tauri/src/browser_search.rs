//! Web search through a hidden browser window.
//!
//! Search engines block plain HTTP clients quickly (CAPTCHA pages), but a real browser engine
//! (WebView2 on Windows, WebKitGTK on Linux) looks like a normal visitor. This module keeps one
//! hidden window, loads the engine's normal results page, reads the results with a small script
//! and hides again. When the engine asks for a CAPTCHA and the app allows it, the window is shown
//! with a bar on top so the user can solve the check once; cookies are kept for later searches.
//!
//! The window gets no Tauri permissions (capabilities only list "main"), so pages loaded in it
//! cannot call Credence's commands.

use serde::{Deserialize, Serialize};
use std::sync::Mutex as StdMutex;
use std::time::{Duration, Instant};
use tauri::webview::PageLoadEvent;
use tauri::{AppHandle, Manager, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent};
use tokio::sync::{mpsc, oneshot, Mutex};

const LABEL: &str = "search-browser";
/// The Skip button links here; navigation to it is cancelled and counts as "skip".
const SKIP_HOST: &str = "credence-skip.invalid";
const QUIET_TIMEOUT: Duration = Duration::from_secs(20);
const DEFAULT_INTERACTIVE_TIMEOUT: Duration = Duration::from_secs(90);

enum Event {
    Loaded(String),
    Skip,
}

/// One search at a time; page events go to whoever is searching now.
#[derive(Default)]
pub struct SearchBrowser {
    lock: Mutex<()>,
    events: StdMutex<Option<mpsc::UnboundedSender<Event>>>,
}

impl SearchBrowser {
    fn send(&self, e: Event) {
        if let Some(tx) = self.events.lock().unwrap().as_ref() {
            let _ = tx.send(e);
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Hit {
    pub title: String,
    pub url: String,
    #[serde(default)]
    pub snippet: String,
}

#[derive(Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct BrowserResult {
    /// "ok" | "captcha" | "skipped" | "timeout" | "error"
    pub status: &'static str,
    pub hits: Vec<Hit>,
    /// A direct answer box (Google AI Overview), when the page has one.
    pub answer: Option<String>,
    pub detail: Option<String>,
}

impl BrowserResult {
    fn fail(status: &'static str, detail: impl Into<String>) -> Self {
        Self { status, hits: vec![], answer: None, detail: Some(detail.into()) }
    }
}

#[derive(Deserialize, Default)]
struct Scan {
    /// "results" | "empty" | "captcha" | "unknown"
    #[serde(default)]
    state: String,
    #[serde(default)]
    hits: Vec<Hit>,
    #[serde(default)]
    answer: String,
}

fn engine_url(engine: &str, query: &str) -> Result<Url, String> {
    let base = match engine {
        "google" => "https://www.google.com/search?hl=en&num=10",
        "bing" => "https://www.bing.com/search?setlang=en",
        "duckduckgo" => "https://duckduckgo.com/?ia=web&kl=wt-wt",
        other => return Err(format!("Unknown search engine: {other}")),
    };
    let mut url = Url::parse(base).map_err(|e| e.to_string())?;
    url.query_pairs_mut().append_pair("q", query);
    Ok(url)
}

/// Shared helpers + the per-engine reader. Each script returns a JSON string `Scan`.
/// Kept loose on purpose (headings inside links, any snippet-ish text) so small layout
/// changes do not break it. No innerHTML: Google enforces Trusted Types.
const COMMON_JS: &str = r#"
const __txt = (e) => (e ? (e.innerText || e.textContent || '').replace(/\s+/g, ' ').trim() : '');
const __body = () => __txt(document.body).slice(0, 4000);
const __http = (u) => /^https?:\/\//.test(u || '');
"#;

const GOOGLE_JS: &str = r#"
(() => {
  const u = location.href, t = __body();
  if (/\/sorry\/|consent\.google\./.test(u) || document.querySelector('#captcha-form, form[action*="sorry"], iframe[src*="recaptcha"]') || /unusual traffic|not a robot/i.test(t))
    return JSON.stringify({ state: 'captcha' });
  const hits = [], seen = new Set();
  for (const h of document.querySelectorAll('#search a h3, #rso a h3, #main a h3')) {
    const a = h.closest('a'); if (!a) continue;
    let href = a.href;
    try { const x = new URL(href); if (x.pathname === '/url') href = x.searchParams.get('q') || x.searchParams.get('url') || href; } catch (e) {}
    if (!__http(href) || seen.has(href)) continue;
    seen.add(href);
    const box = a.closest('[data-hveid]') || a.closest('.g') || a.parentElement;
    const sn = box && box.querySelector('[data-sncf], .VwiC3b, [style*="line-clamp"]');
    let snippet = sn ? __txt(sn) : __txt(box).replace(__txt(h), '');
    hits.push({ title: __txt(h), url: href, snippet: snippet.slice(0, 400) });
    if (hits.length >= 10) break;
  }
  let answer = '';
  const head = [...document.querySelectorAll('h1, h2, [role="heading"]')].find((e) => /^AI Overview$/i.test(__txt(e)));
  if (head) {
    let c = head; for (let i = 0; i < 4 && c.parentElement && __txt(c).length < 200; i++) c = c.parentElement;
    answer = __txt(c).replace(/^AI Overview\s*/i, '').slice(0, 1500);
  }
  return JSON.stringify({ state: hits.length ? 'results' : (document.querySelector('#search, #rso') ? 'empty' : 'unknown'), hits, answer });
})()
"#;

const BING_JS: &str = r#"
(() => {
  const t = __body();
  if (document.querySelector('#b_captcha, .b_captcha, iframe[src*="challenges.cloudflare"], #turnstile-widget') || /verify you are a human|solve the challenge|unusual traffic/i.test(t))
    return JSON.stringify({ state: 'captcha' });
  const real = (href) => {
    try {
      const x = new URL(href);
      const k = x.searchParams.get('u');
      if (/bing\.com$/.test(x.hostname) && k && k.startsWith('a1')) {
        const b = k.slice(2).replace(/-/g, '+').replace(/_/g, '/');
        return decodeURIComponent(escape(atob(b + '==='.slice((b.length + 3) % 4))));
      }
    } catch (e) {}
    return href;
  };
  const hits = [];
  for (const li of document.querySelectorAll('#b_results > li.b_algo')) {
    const a = li.querySelector('h2 a'); if (!a) continue;
    const url = real(a.href);
    if (!__http(url)) continue;
    const sn = li.querySelector('.b_caption p, .b_lineclamp2, .b_lineclamp3, .b_lineclamp4, .b_algoSlug, p');
    hits.push({ title: __txt(a), url, snippet: __txt(sn).slice(0, 400) });
    if (hits.length >= 10) break;
  }
  return JSON.stringify({ state: hits.length ? 'results' : (document.querySelector('#b_results') ? 'empty' : 'unknown'), hits });
})()
"#;

const DDG_JS: &str = r#"
(() => {
  const t = __body();
  if (document.querySelector('.anomaly-modal__modal, #challenge-form') || /bots use DuckDuckGo|confirm this search was made by a human/i.test(t))
    return JSON.stringify({ state: 'captcha' });
  const hits = [];
  for (const art of document.querySelectorAll('article[data-testid="result"], li[data-layout="organic"] article')) {
    const a = art.querySelector('a[data-testid="result-title-a"], h2 a'); if (!a || !__http(a.href)) continue;
    const sn = art.querySelector('[data-result="snippet"], [data-testid="result-snippet"]');
    hits.push({ title: __txt(a), url: a.href, snippet: __txt(sn).slice(0, 400) });
    if (hits.length >= 10) break;
  }
  const noRes = /No results found for/i.test(t);
  return JSON.stringify({ state: hits.length ? 'results' : (noRes ? 'empty' : 'unknown'), hits });
})()
"#;

const BANNER_JS: &str = r#"
(() => {
  if (document.getElementById('__credence_bar')) return;
  const bar = document.createElement('div');
  bar.id = '__credence_bar';
  bar.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:2147483647;display:flex;gap:12px;align-items:center;justify-content:space-between;padding:10px 16px;background:#4f46e5;color:#fff;font:500 14px/1.4 system-ui,sans-serif;box-shadow:0 2px 8px rgba(0,0,0,.25)';
  const msg = document.createElement('span');
  msg.textContent = 'Credence web search: please solve this check once. Credence continues by itself when it is done.';
  const skip = document.createElement('a');
  skip.href = 'https://credence-skip.invalid/';
  skip.textContent = 'Skip';
  skip.style.cssText = 'flex-shrink:0;color:#fff;background:rgba(255,255,255,.2);padding:5px 14px;border-radius:8px;text-decoration:none';
  bar.append(msg, skip);
  document.documentElement.appendChild(bar);
  if (document.body) document.body.style.marginTop = '48px';
})()
"#;

fn reader_js(engine: &str) -> String {
    let js = match engine {
        "google" => GOOGLE_JS,
        "bing" => BING_JS,
        _ => DDG_JS,
    };
    // One outer function so the helpers can be declared again on every retry.
    format!("(() => {{\n{COMMON_JS}\nreturn {};\n}})()", js.trim())
}

/// Runs a script and returns its (JSON string) result parsed.
async fn eval_json(win: &WebviewWindow, js: &str) -> Result<serde_json::Value, String> {
    let (tx, rx) = oneshot::channel::<String>();
    let tx = StdMutex::new(Some(tx));
    win.eval_with_callback(js, move |out| {
        if let Some(t) = tx.lock().unwrap().take() {
            let _ = t.send(out);
        }
    })
    .map_err(|e| e.to_string())?;
    let raw = tokio::time::timeout(Duration::from_secs(6), rx)
        .await
        .map_err(|_| "The page did not answer in time.".to_string())?
        .map_err(|e| e.to_string())?;
    let v: serde_json::Value = serde_json::from_str(&raw).unwrap_or(serde_json::Value::Null);
    // The script returns a JSON string, which arrives JSON-encoded once more.
    Ok(match v {
        serde_json::Value::String(s) => serde_json::from_str(&s).unwrap_or(serde_json::Value::Null),
        other => other,
    })
}

/// Reads the page, retrying a few times while results are still being drawn.
async fn scan(win: &WebviewWindow, engine: &str) -> Scan {
    let js = reader_js(engine);
    let mut last = Scan::default();
    for attempt in 0..7 {
        if attempt > 0 {
            tokio::time::sleep(Duration::from_millis(600)).await;
        }
        let s: Scan = match eval_json(win, &js).await {
            Ok(v) => serde_json::from_value(v).unwrap_or_default(),
            Err(_) => Scan::default(),
        };
        match s.state.as_str() {
            "results" | "captcha" => return s,
            // An empty results page can still be loading; give it a moment.
            "empty" if attempt >= 3 => return s,
            _ => last = s,
        }
    }
    last
}

fn window(app: &AppHandle, first_url: &Url) -> Result<(WebviewWindow, bool), String> {
    if let Some(w) = app.get_webview_window(LABEL) {
        return Ok((w, false));
    }
    let on_load = app.clone();
    let on_nav = app.clone();
    let win = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::External(first_url.clone()))
        .title("Credence web search")
        .inner_size(1000.0, 760.0)
        .visible(false)
        .skip_taskbar(true)
        .on_page_load(move |_w, payload| {
            if payload.event() == PageLoadEvent::Finished {
                on_load.state::<SearchBrowser>().send(Event::Loaded(payload.url().to_string()));
            }
        })
        .on_navigation(move |url| {
            if url.host_str() == Some(SKIP_HOST) {
                on_nav.state::<SearchBrowser>().send(Event::Skip);
                return false;
            }
            true
        })
        .build()
        .map_err(|e| format!("Could not open the search window: {e}"))?;
    // Closing the window means "skip"; keep it for the next search.
    let (w2, app2) = (win.clone(), app.clone());
    win.on_window_event(move |e| {
        if let WindowEvent::CloseRequested { api, .. } = e {
            api.prevent_close();
            let _ = w2.hide();
            app2.state::<SearchBrowser>().send(Event::Skip);
        }
    });
    Ok((win, true))
}

fn show_for_check(win: &WebviewWindow) {
    let _ = win.set_title("Credence web search: please solve the check");
    let _ = win.set_skip_taskbar(false);
    let _ = win.show();
    let _ = win.unminimize();
    let _ = win.set_focus();
    let _ = win.eval(BANNER_JS);
}

fn put_away(win: &WebviewWindow) {
    let _ = win.hide();
    let _ = win.set_skip_taskbar(true);
    let _ = win.set_title("Credence web search");
    // Stop the page's scripts in the background.
    if let Ok(blank) = Url::parse("about:blank") {
        let _ = win.navigate(blank);
    }
}

/// Google sometimes wraps result links in its own redirect; ask for the target without following it.
async fn resolve_redirects(hits: &mut [Hit]) {
    let client = match reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(5))
        .build()
    {
        Ok(c) => c,
        Err(_) => return,
    };
    let jobs = hits.iter().map(|h| {
        let client = client.clone();
        let url = h.url.clone();
        async move {
            let wrapped = Url::parse(&url)
                .map(|u| u.host_str().is_some_and(|h| h.contains("google.")) && u.path().starts_with("/goto"))
                .unwrap_or(false);
            if !wrapped {
                return None;
            }
            let res = client.get(&url).send().await.ok()?;
            let loc = res.headers().get(reqwest::header::LOCATION)?.to_str().ok()?.to_string();
            loc.starts_with("http").then_some(loc)
        }
    });
    let found = futures_util::future::join_all(jobs).await;
    for (h, f) in hits.iter_mut().zip(found) {
        if let Some(u) = f {
            h.url = u;
        }
    }
}

/// Searches one engine ("google", "bing", "duckduckgo") in the hidden window.
/// `interactive`: on a CAPTCHA, show the window and wait for the user (up to `timeout_ms`).
#[tauri::command]
pub async fn browser_search(
    app: AppHandle,
    engine: String,
    query: String,
    interactive: bool,
    timeout_ms: Option<u64>,
) -> Result<BrowserResult, String> {
    let state = app.state::<SearchBrowser>();
    let _one_at_a_time = state.lock.lock().await;
    let url = engine_url(&engine, query.trim())?;

    let (tx, mut rx) = mpsc::unbounded_channel();
    *state.events.lock().unwrap() = Some(tx);
    let result = run(&app, &engine, &url, interactive, timeout_ms, &mut rx).await;
    *state.events.lock().unwrap() = None;
    Ok(result)
}

async fn run(
    app: &AppHandle,
    engine: &str,
    url: &Url,
    interactive: bool,
    timeout_ms: Option<u64>,
    rx: &mut mpsc::UnboundedReceiver<Event>,
) -> BrowserResult {
    let (win, created) = match window(app, url) {
        Ok(w) => w,
        Err(e) => return BrowserResult::fail("error", e),
    };
    if !created {
        if let Err(e) = win.navigate(url.clone()) {
            return BrowserResult::fail("error", e.to_string());
        }
    }
    let limit = if interactive {
        timeout_ms.map(Duration::from_millis).unwrap_or(DEFAULT_INTERACTIVE_TIMEOUT)
    } else {
        QUIET_TIMEOUT
    };
    let deadline = Instant::now() + limit;
    let mut showing = false;

    let outcome = loop {
        let left = deadline.saturating_duration_since(Instant::now());
        let event = match tokio::time::timeout(left, rx.recv()).await {
            Ok(Some(e)) => e,
            Ok(None) => break BrowserResult::fail("error", "The search window closed."),
            Err(_) if showing => break BrowserResult::fail("timeout", "The check was not solved in time."),
            Err(_) => break BrowserResult::fail("timeout", "The search page took too long to load."),
        };
        let loaded = match event {
            Event::Skip => break BrowserResult::fail("skipped", "Skipped by the user."),
            Event::Loaded(u) => u,
        };
        if loaded.starts_with("about:") || loaded.contains(SKIP_HOST) {
            continue;
        }
        let s = scan(&win, engine).await;
        match s.state.as_str() {
            "results" => {
                let mut hits = s.hits;
                resolve_redirects(&mut hits).await;
                let answer = Some(s.answer).filter(|a| a.len() > 40);
                break BrowserResult { status: "ok", hits, answer, detail: None };
            }
            "empty" => break BrowserResult { status: "ok", hits: vec![], answer: None, detail: None },
            "captcha" if interactive => {
                // Show (again after each new page, the bar is gone after a navigation).
                show_for_check(&win);
                showing = true;
            }
            "captcha" => break BrowserResult::fail("captcha", "The search engine asked for a CAPTCHA."),
            // A page we don't recognise. While the user is solving a check, keep waiting.
            _ if showing => {
                let _ = win.eval(BANNER_JS);
            }
            _ => break BrowserResult::fail("error", "Could not read the results page."),
        }
    };
    put_away(&win);
    outcome
}
