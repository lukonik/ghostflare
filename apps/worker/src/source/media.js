// Ghost's audio and video controls use the same speeds, time display and sliders.
for (const card of document.querySelectorAll(".kg-audio-card, .kg-video-card")) {
  const media = card.querySelector("audio,video");
  const video = media.tagName === "VIDEO";
  const prefix = video ? "kg-video-" : "kg-audio-";
  const get = (part) => card.querySelector("." + prefix + part);
  const hide = (part, hidden) => get(part).classList.toggle(prefix + "hide", hidden);
  const time = (value) =>
    Math.floor(value / 60) + ":" + String(Math.floor(value % 60)).padStart(2, "0");
  const seek = get("seek-slider");
  const volume = get("volume-slider");
  let seeking = false;
  function progress() {
    if (!seeking) seek.value = Math.floor(media.currentTime);
    get("current-time").textContent = time(seek.value);
    seek.style.setProperty("--filled", (100 * seek.value) / (Number(seek.max) || 1) + "%");
  }
  function duration() {
    if (!Number.isFinite(media.duration)) return;
    get("duration").textContent = time(media.duration);
    seek.max = Math.floor(media.duration);
    progress();
  }
  function sound() {
    hide("mute-icon", !media.muted);
    hide("unmute-icon", media.muted);
    volume.value = media.volume * 100;
    volume.style.setProperty("--filled", volume.value + "%");
  }
  function playback() {
    hide("play-icon", !media.paused);
    hide("pause-icon", media.paused);
    if (video) {
      get("overlay").classList.toggle(
        "kg-video-hide-animated",
        media.loop || !media.paused || media.currentTime > 0,
      );
      get("player-container").classList.remove("kg-video-hide-animated");
    }
  }
  const play = () => media.play().catch(playback);
  get("play-icon").onclick = play;
  get("pause-icon").onclick = () => media.pause();
  get("mute-icon").onclick = () => (media.muted = false);
  get("unmute-icon").onclick = () => (media.muted = true);
  const rates = [
    [0.75, "0.7×"],
    [1, "1×"],
    [1.25, "1.2×"],
    [1.75, "1.7×"],
    [2, "2×"],
  ];
  get("playback-rate").onclick = () => {
    const next =
      rates[(rates.findIndex(([rate]) => rate === media.playbackRate) + 1) % rates.length];
    media.playbackRate = next[0];
    get("playback-rate").textContent = next[1];
  };
  volume.oninput = () => (media.volume = volume.value / 100);
  seek.oninput = () => {
    seeking = true;
    progress();
  };
  seek.onchange = () => {
    media.currentTime = Number(seek.value);
    seeking = false;
  };
  media.addEventListener("durationchange", duration);
  media.addEventListener("timeupdate", progress);
  media.addEventListener("volumechange", sound);
  for (const event of ["play", "pause", "ended"]) media.addEventListener(event, playback);
  if (video && !media.loop) {
    get("container").onclick = (event) => {
      if (event.target.closest("input,button:not(.kg-video-large-play-icon)")) return;
      if (media.paused) play();
      else media.pause();
    };
    const fade = (hidden) =>
      get("player-container").classList.toggle("kg-video-hide-animated", hidden);
    card.onmouseenter = () => fade(false);
    card.onmouseleave = () => fade(!media.paused);
    card.onfocusin = () => fade(false);
  }
  duration();
  playback();
  sound();
}
