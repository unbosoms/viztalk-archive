/* Claude in Chrome の javascript_tool で実行する: 実況ツイートを収集して sessionStorage に貯める。
   bin/x-tweet-collector.js (ブックマークレット) と同じ項目を取るが、以下が違う:
     - 先頭に const KEY = "145_2026-09-10"; を付けて実行する (回数_開催日)
     - 結果はダウンロードせず sessionStorage "__vt_collect" に ID で和集合として貯める
       (同じタブなら画面遷移しても残るので、複数の検索ページの結果を重ねられる)
     - 最後に x-tweet-download-claude.js でまとめて 1 ファイルとしてダウンロードする
   前提: タブが表示状態 (document.visibilityState === "visible") であること。
     非表示タブだと X が続きを読み込まず、最初の 10 件前後で止まる。
     Claude in Chrome では computer の screenshot を撮るとタブが前面に出る。 */
await (async () => {
    await new Promise(r => setTimeout(r, 5000));
    /* 1 件の投稿を読む。X の画面構造は 2 種類あり、切り替わることがあるので両方に対応する:
         A: data-testid あり (引用は div[role="link"] の中)。2027-01-01 時点はこちら
         B: data-testid なし、id が "-time" "-text" 等で終わる (引用は入れ子の article)。2026-12 下旬に出た
       引用された投稿は null。posted_at は投稿 ID に含まれる作成時刻から求める。 */
    const parseTweet = art => {
        if (art.parentElement.closest("article")) return null;
        const quoted = e => e.closest("article") !== art || art.contains(e.parentElement.closest('div[role="link"]'));
        const own = sel => [...art.querySelectorAll(sel)].find(e => !quoted(e));
        const link = own('a[id$="-time"]') || [...art.querySelectorAll('a[href*="/status/"]')]
            .find(e => !quoted(e) && /^\/[^/]+\/status\/\d+$/.test(e.getAttribute("href")));
        const m = link?.getAttribute("href").match(/^\/([^/]+)\/status\/(\d+)/);
        if (!m) return null;
        const count = (...names) => {
            const sel = names.map(n => '[data-testid="' + n + '"], [data-engagement-action="' + n + '"] button').join(", ");
            const label = own(sel)?.getAttribute("aria-label") || "";
            return parseInt(label.replace(/,/g, "").match(/\d+/)?.[0] || "0", 10);
        };
        const sec = Math.floor((Number(BigInt(m[2]) >> 22n) + 1288834974657) / 1000);
        const replyTo = own('[data-testid="reply-to-status-name-container"] a, [id$="-reply"] a[href^="/"]')?.getAttribute("href").slice(1) || null;
        return {
            id: m[2],
            url: "https://x.com/" + m[1] + "/status/" + m[2],
            author_name: own('[data-testid="User-Name"] a span, [id$="-author"] [dir="auto"]')?.textContent.trim() || m[1],
            author_handle: m[1],
            posted_at: new Date(sec * 1000).toISOString(),
            text: (own('[data-testid="tweetText"], [id$="-text"]')?.innerText || "").trim(),
            is_reply: !!replyTo,
            reply_to_handle: replyTo,
            has_media: !!art.querySelector('[data-testid="tweetPhoto"], [data-testid="videoPlayer"], [data-engagement-action="media"], video'),
            metrics: { replies: count("reply"), reposts: count("retweet", "unretweet"), likes: count("like", "unlike") },
        };
    };
    const store = JSON.parse(sessionStorage.getItem("__vt_collect") || "{}");
    store[KEY] = store[KEY] || {};
    const S = store[KEY];
    const before = Object.keys(S).length;
    const extract = () => {
        for (const art of document.querySelectorAll("article")) {
            const t = parseTweet(art);
            if (t) S[t.id] = t;
        }
        sessionStorage.setItem("__vt_collect", JSON.stringify(store));
    };
    let lastCount = 0, noGrowth = 0;
    const log = [];
    for (let i = 0; i < 200; i++) {
        extract();
        window.scrollBy(0, window.innerHeight * 0.9);
        await new Promise(r => setTimeout(r, 2500));
        const c = Object.keys(S).length;
        if (c === lastCount) { if (++noGrowth >= 6) break; } else noGrowth = 0;
        lastCount = c;
        log.push(c);
    }
    extract();
    return JSON.stringify({
        key: KEY, before, after: Object.keys(S).length,
        on_page: document.querySelectorAll("article").length,
        visibility: document.visibilityState, log: log.join(","),
    });
})();
