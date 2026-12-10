// ============ iPod-style YouTube music player ============
// `url` = main YouTube video (official artist/label uploads where possible),
// `backup` = another upload that plays if the main one is blocked.
// Visitors can add extra songs themselves; those are saved in their browser.
const SONGS = [
  // the mascots' own songs first, then GMMTV series OSTs (official GMMTV uploads)
  { title: "SAMTUABAHT", artist: "MUVMUV · LUNAR · ANY", url: "https://www.youtube.com/watch?v=MBPyIOYFy7E" },
  { title: "I'm Your MUVMUV", artist: "MUVMUV", url: "https://www.youtube.com/watch?v=oshS6lZlt_0" },
  { title: "Happy Family", artist: "GMMTV mascots", url: "https://www.youtube.com/watch?v=uZF2bxBXSMM" },
  { title: "I am POLCASAN", artist: "POLCASAN", url: "https://www.youtube.com/watch?v=oMGtK8yLlUE", backup: "https://www.youtube.com/watch?v=ULbeQxgSntE" },
  { title: "Just Friend?", artist: "Nanon · Bad Buddy OST", url: "https://www.youtube.com/watch?v=bGsQLF2b3y4" },
  { title: "Our Song", artist: "Nanon · Bad Buddy OST", url: "https://www.youtube.com/watch?v=WoiUDjrz5po" },
  { title: "Let Me Tell You", artist: "Fourth · My School President OST", url: "https://www.youtube.com/watch?v=sa11tgLpEvQ" },
  { title: "Rock & Star", artist: "Fourth · My School President OST", url: "https://www.youtube.com/watch?v=BHcgRZYrczo", backup: "https://www.youtube.com/watch?v=U-3esx6D5Ug" },
  { title: "Love Love Love", artist: "Gemini · My School President OST", url: "https://www.youtube.com/watch?v=Su3YL9cWGU8", backup: "https://www.youtube.com/watch?v=-v4iqWj53Wc" },
  { title: "Hook", artist: "Gemini · My School President OST", url: "https://www.youtube.com/watch?v=lj3bhv2FGDc" },
  { title: "Healing", artist: "Gemini · Fourth · Ford · Satang", url: "https://www.youtube.com/watch?v=jy-vwRPvqTY" },
  { title: "Let's Try", artist: "Khaotung · Only Friends OST", url: "https://www.youtube.com/watch?v=aXz36cq08cU", backup: "https://www.youtube.com/watch?v=86HUitStdI4" },
  { title: "Last Twilight", artist: "William · Last Twilight OST", url: "https://www.youtube.com/watch?v=MiQ5m9BHnQI" },
  { title: "Better Days", artist: "Jimmy · Sea · Last Twilight OST", url: "https://www.youtube.com/watch?v=C_HJNy_ZgyU", backup: "https://www.youtube.com/watch?v=hym1uuljhZ8" },
  { title: "Kan Goo", artist: "Bright · 2gether OST", url: "https://www.youtube.com/watch?v=cbBE2mXa-Yo", backup: "https://www.youtube.com/watch?v=sc6HqMupqq4" },
  { title: "One Hug", artist: "Bright · 2gether The Movie OST", url: "https://www.youtube.com/watch?v=spglYzwnjs8", backup: "https://www.youtube.com/watch?v=itXYWAk_RY8" },
  { title: "Please Be Mine", artist: "Fourth", url: "https://www.youtube.com/watch?v=nVdQ5UkVNaA" },
];

const music = (() => {
  // built-in songs always come from SONGS; only songs a visitor added are stored
  const extra = JSON.parse(localStorage.getItem("gm-extra-songs") || "[]");
  const songs = [...SONGS.map((s) => ({ ...s })), ...extra];
  let idx = 0, player = null, ready = false, playing = false, pending = null, usingBackup = false;

  const list = document.getElementById("songList");
  const screenTitle = document.getElementById("npTitle");
  const vidWrap = document.getElementById("vidWrap");
  const save = () => localStorage.setItem("gm-extra-songs", JSON.stringify(songs.slice(SONGS.length)));

  function parseId(u) {
    if (!u) return null;
    u = u.trim();
    if (/^[\w-]{11}$/.test(u)) return u;
    const m = u.match(/(?:v=|youtu\.be\/|embed\/|shorts\/|live\/)([\w-]{11})/);
    return m ? m[1] : null;
  }

  function render() {
    list.innerHTML = "";
    songs.forEach((s, i) => {
      const li = document.createElement("li");
      li.className = i === idx ? "on" : "";
      li.innerHTML = `<span><b>${esc(s.title)}</b><small>${esc(s.artist || "")}</small></span><em>${parseId(s.url) ? (i === idx && playing ? "♪" : "›") : "+"}</em>`;
      li.onclick = () => (parseId(s.url) ? play(i) : askLink(i));
      list.appendChild(li);
    });
    const add = document.createElement("li");
    add.className = "add";
    add.innerHTML = `<span><b>+ Add a song</b><small>paste any YouTube link</small></span>`;
    add.onclick = addSong;
    list.appendChild(add);
    document.getElementById("ppIcon").textContent = playing ? "❚❚" : "▶";
  }
  function esc(t) { return String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }

  function askLink(i) {
    const s = songs[i];
    const u = prompt(`Paste a YouTube link for "${s.title}" (${s.artist}).\n\nTip: search it on YouTube, copy the address and paste it here.`);
    if (!u) return;
    if (!parseId(u)) return alert("That doesn't look like a YouTube link.");
    s.url = u.trim(); save(); play(i);
  }
  function addSong() {
    const title = prompt("Song name (e.g. an ending theme):");
    if (!title) return;
    const u = prompt(`YouTube link for "${title}":`);
    if (!parseId(u)) return alert("That doesn't look like a YouTube link.");
    songs.push({ title, artist: "Added by you", url: u.trim() }); save(); play(songs.length - 1);
  }

  function play(i) {
    idx = (i + songs.length) % songs.length;
    const id = parseId(songs[idx].url);
    screenTitle.textContent = songs[idx].title;
    if (!id) { render(); return; }
    vidWrap.hidden = false;
    usingBackup = false;
    if (!ready) { pending = id; loadApi(); render(); return; }
    player.loadVideoById(id); playing = true; render();
  }
  function step(d) {
    for (let k = 1; k <= songs.length; k++) {
      const j = (idx + d * k + songs.length * 2) % songs.length;
      if (parseId(songs[j].url)) return play(j);
    }
  }
  function toggle() {
    if (!ready || !player) { const first = songs.findIndex((s) => parseId(s.url)); return first >= 0 ? play(first) : askLink(idx); }
    playing ? player.pauseVideo() : player.playVideo();
  }

  let apiLoading = false;
  function loadApi() {
    if (apiLoading) return; apiLoading = true;
    window.onYouTubeIframeAPIReady = () => {
      player = new YT.Player("ytPlayer", {
        width: 240, height: 135, videoId: pending || undefined,
        playerVars: { playsinline: 1, rel: 0, modestbranding: 1 },
        events: {
          onReady: () => { ready = true; if (pending) { player.playVideo(); playing = true; render(); } },
          onStateChange: (e) => {
            if (e.data === 1) playing = true;
            if (e.data === 2) playing = false;
            if (e.data === 0) { playing = false; step(1); }
            render();
          },
          // main video blocked/removed → try the backup, then skip to the next song
          onError: () => {
            const b = parseId(songs[idx].backup);
            if (b && !usingBackup) { usingBackup = true; player.loadVideoById(b); }
            else setTimeout(() => step(1), 600);
          },
        },
      });
    };
    const s = document.createElement("script"); s.src = "https://www.youtube.com/iframe_api"; document.head.appendChild(s);
  }

  document.getElementById("wPrev").onclick = () => step(-1);
  document.getElementById("wNext").onclick = () => step(1);
  document.getElementById("wPlay").onclick = toggle;
  document.getElementById("wCenter").onclick = toggle;
  document.getElementById("wMenu").onclick = () => { vidWrap.hidden = !vidWrap.hidden; };
  document.getElementById("npToggle").onclick = () => document.getElementById("ipod").classList.toggle("min");
  render();
  return { play, toggle };
})();
