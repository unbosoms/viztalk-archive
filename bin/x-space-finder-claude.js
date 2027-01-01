/* Claude in Chrome の javascript_tool で実行する: X 検索結果からスペースのカードを拾う。
   前提: 開いているタブが次のような X 検索ページで、タブが表示状態 (visible) であること。
     https://x.com/search?f=live&q=url:spaces since:2026-09-01 (#Vizトーク OR from:YusukeNakanish3)
   スペースの ID はカードの DOM に無いため、投稿内の各要素の React fiber の props から "spaces/<ID>" を探す。
   戻り値: {visibility, articles, count, rows: [{posted_jst, space_id, card}]} の JSON 文字列 (URL クエリを含めないこと)。
   articles があるのに count が 0 のときは、X の画面構造が変わった疑いがある。 */
await (async () => {
    const findSpaces = art => {
        const res = new Set();
        for (const el of [art, ...art.querySelectorAll("*")]) {
            const k = Object.keys(el).find(k => k.startsWith("__reactFiber"));
            for (let f = el[k], d = 0; f && d < 8; f = f.return, d++) {
                const seen = new Set();
                try {
                    const s = JSON.stringify(f.memoizedProps, (key, v) => {
                        if (typeof v === "object" && v) { if (seen.has(v)) return; seen.add(v); }
                        if (key.startsWith("_")) return;
                        return v;
                    });
                    for (const m of (s || "").matchAll(/spaces\/(1[A-Za-z0-9]{12,13})(?![A-Za-z0-9])/g)) res.add(m[1]);
                } catch (e) {}
            }
        }
        return [...res];
    };
    await new Promise(r => setTimeout(r, 4000));
    const out = new Map();
    let last = 0, same = 0;
    for (let i = 0; i < 60; i++) {
        for (const a of document.querySelectorAll("article")) {
            /* 投稿時刻のリンク。X の画面構造によって id が付かないことがあるので、href でも探す */
            const link = a.querySelector('a[id$="-time"]') || [...a.querySelectorAll('a[href*="/status/"]')]
                .find(e => /^\/[^/]+\/status\/\d+$/.test(e.getAttribute("href")));
            const id = link?.getAttribute("href").match(/\/status\/(\d+)/)?.[1];
            if (!id || out.has(id) || a.parentElement.closest("article")) continue;
            const ids = findSpaces(a);
            if (!ids.length) continue;
            const posted = new Date(Number(BigInt(id) >> 22n) + 1288834974657);
            out.set(id, {
                posted_jst: posted.toLocaleString("sv", { timeZone: "Asia/Tokyo" }),
                space_id: ids[0],
                card: a.innerText.replace(/\n/g, " | ").slice(0, 250),
            });
        }
        window.scrollBy(0, window.innerHeight * 0.9);
        await new Promise(r => setTimeout(r, 2500));
        if (out.size === last) { if (++same >= 5) break; } else same = 0;
        last = out.size;
    }
    const rows = [...out.values()].sort((a, b) => (a.posted_jst || "").localeCompare(b.posted_jst || ""));
    return JSON.stringify({ visibility: document.visibilityState, articles: document.querySelectorAll("article").length, count: rows.length, rows });
})();
