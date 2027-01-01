// Nettsiden rundt Action Hero II: lyd, fullskjerm, taster og nye utgaver.
"use strict";

// ---------- Lyd ----------
window.ahLyd = (() => {
  const lyd = new AudioContext({ latencyHint: "interactive" });
  const buffere = {}, kanaler = {};
  let neste = 1000, sisteStart = 0, sisteKall = -100;
  const vekk = () => { if (!document.hidden) lyd.resume(); };
  for (const navn of ["pointerdown", "keydown", "touchend"])
    window.addEventListener(navn, vekk, true);
  document.addEventListener("visibilitychange",
    () => document.hidden ? lyd.suspend() : lyd.resume());

  function hent(navn) {
    if (buffere[navn]) return;
    const plass = { klar: null };
    buffere[navn] = plass;
    fetch(`lyd/${navn}.ogg?v=${window.AH_VERSJON}`)
      .then(svar => { if (!svar.ok) throw svar.status; return svar.arrayBuffer(); })
      .then(data => lyd.decodeAudioData(data))
      .then(data => { plass.klar = data; })
      .catch(feil => {
        console.warn("Lyd mangler:", navn, feil);
        // Prøver igjen litt senere
        setTimeout(() => { if (buffere[navn] === plass) { delete buffere[navn]; hent(navn); } }, 3000);
      });
  }
  const klar = navn => !!(buffere[navn] && buffere[navn].klar);

  function stopp(nummer) {
    const k = kanaler[nummer];
    delete kanaler[nummer];
    if (!k || !k.kilde) return;
    // En kort uttoning, så det ikke knepper
    k.styrke.gain.setTargetAtTime(0, lyd.currentTime, 0.008);
    try { k.kilde.stop(lyd.currentTime + 0.05); } catch (feil) {}
  }
  function sett(nummer, k, navn, sloyfe) {
    // Spor som startes i samme øyeblikk, får nøyaktig samme starttid
    const naa = performance.now();
    if (!sloyfe) k.start = lyd.currentTime;
    else {
      if (naa - sisteKall > 60) sisteStart = lyd.currentTime + 0.03;
      sisteKall = naa;
      k.start = sisteStart;
    }
    k.kilde = lyd.createBufferSource();
    k.kilde.buffer = buffere[navn].klar;
    k.kilde.loop = sloyfe;
    k.styrke = lyd.createGain();
    k.styrke.gain.value = k.volum;
    k.kilde.connect(k.styrke).connect(lyd.destination);
    k.kilde.onended = () => { if (kanaler[nummer] === k) delete kanaler[nummer]; };
    k.kilde.start(k.start);
  }
  function spill(nummer, navn, volum, sloyfe) {
    stopp(nummer);
    const k = { volum: volum };
    kanaler[nummer] = k;
    if (klar(navn)) sett(nummer, k, navn, sloyfe);
    else if (sloyfe) {
      hent(navn);
      const vent = () => {
        if (kanaler[nummer] !== k) return;
        if (klar(navn)) sett(nummer, k, navn, sloyfe); else setTimeout(vent, 30);
      };
      vent();
    } else delete kanaler[nummer];
  }
  function volum(nummer, verdi) {
    const k = kanaler[nummer];
    if (!k) return;
    k.volum = verdi;
    if (!k.styrke) return;
    if (lyd.currentTime <= k.start + 0.003) k.styrke.gain.value = verdi;
    else k.styrke.gain.setTargetAtTime(verdi, lyd.currentTime, 0.015);
  }
  return {
    hent, klar, spill, volum, stopp, lyd, kanaler,
    glem: navn => { delete buffere[navn]; },
    ledig: () => { neste = neste >= 1031 ? 1000 : neste + 1; return neste; },
    aktiv: nummer => !!kanaler[nummer],
  };
})();

// ---------- Siden ----------
window.ahSide = (() => {
  const side = { ny: "" };
  const kort = (() => {
    try {
      const gl = document.createElement("canvas").getContext("webgl",
        { failIfMajorPerformanceCaveat: true });
      if (!gl) return false;
      const ledd = gl.getExtension("WEBGL_lose_context");
      if (ledd) ledd.loseContext();
      return true;
    } catch (feil) { return false; }
  })();
  side.harKort = () => kort && !location.search.includes("cpu");

  side.storrelse = kvalitet => {
    const tetthet = window.devicePixelRatio || 1;
    let b = Math.max(320, innerWidth) * tetthet, h = Math.max(180, innerHeight) * tetthet;
    // Mer enn 2560 piksler synes ikke, men koster mye
    const del = Math.min(1, 2560 / b, 1600 / h) * kvalitet;
    return `${Math.round(b * del)} ${Math.round(h * del)}`;
  };

  let musX = 0.5, musY = 0.5;
  for (const navn of ["pointermove", "pointerdown"])
    window.addEventListener(navn, e => {
      musX = e.clientX / innerWidth; musY = e.clientY / innerHeight;
    }, true);
  side.mus = () => `${musX.toFixed(5)} ${musY.toFixed(5)}`;

  // Disse tastene går til spillet i stedet for nettleseren i fullskjerm.
  // Virker i Chrome og Edge. Hold Esc inne for å gå ut.
  const taster = ["Escape", "Tab", "F1", "F11", "KeyW", "KeyA", "KeyS", "KeyD",
    "KeyQ", "KeyE", "KeyR", "KeyT", "KeyF", "KeyN", "KeyH", "KeyJ", "KeyK",
    "KeyI", "KeyP", "Space", "Backspace"];
  side.erFull = () => !!document.fullscreenElement;
  side.settFull = async full => {
    try {
      if (!full) { if (document.fullscreenElement) await document.exitFullscreen(); return; }
      if (navigator.keyboard && navigator.keyboard.lock)
        navigator.keyboard.lock(taster).catch(() => {});
      await document.documentElement.requestFullscreen({ navigationUI: "hide" });
    } catch (feil) { console.warn("Fullskjerm:", feil); }
  };
  document.addEventListener("fullscreenchange", () => {
    if (!document.fullscreenElement && navigator.keyboard && navigator.keyboard.unlock)
      navigator.keyboard.unlock();
  });
  // ---------- Save code ----------
  // Mens boksen er åpen, skal tastene gå til den og ikke til spillet
  let boks = null, limtInn = "";
  for (const navn of ["keydown", "keypress"])
    window.addEventListener(navn, e => {
      if (!boks) return;
      e.stopImmediatePropagation();
      if (navn === "keydown" && e.key === "Escape") lukkBoks();
    }, true);
  const lukkBoks = () => {
    if (boks) boks.remove();
    boks = null;
    document.getElementById("canvas").focus();
  };
  const aapneBoks = (tittel, tekst, knapp, metode) => {
    lukkBoks();
    boks = document.createElement("div");
    boks.id = "kodeboks";
    for (const navn of ["mousedown", "mouseup", "pointerdown", "click", "wheel"])
      boks.addEventListener(navn, e => e.stopPropagation());
    const overskrift = document.createElement("label");
    overskrift.textContent = tittel;
    overskrift.htmlFor = "kodefelt";
    const felt = document.createElement("textarea");
    felt.id = "kodefelt"; felt.value = tekst; felt.spellcheck = false;
    const ja = document.createElement("button"), nei = document.createElement("button");
    ja.textContent = knapp; nei.textContent = "Close";
    ja.onclick = () => metode(felt, ja); nei.onclick = lukkBoks;
    boks.append(overskrift, felt, ja, nei);
    document.body.append(boks);
    felt.focus(); felt.select();
  };
  side.visKode = kode => aapneBoks("Your save code. Keep it somewhere safe.", kode, "Copy",
    async (felt, ja) => {
      felt.focus(); felt.select();
      try { await navigator.clipboard.writeText(felt.value); }
      catch (feil) { document.execCommand("copy"); }
      ja.textContent = "Copied";
    });
  side.hentKode = () => aapneBoks("Paste your save code here.", "", "Use this code",
    felt => { limtInn = felt.value.trim() || "-"; lukkBoks(); });
  side.taKode = () => { const kode = limtInn; limtInn = ""; return kode; };

  window.addEventListener("keydown", e => {
    if (["Tab", "F1", "F11", "Backspace", " ", "ArrowUp", "ArrowDown"].includes(e.key)
        || (e.ctrlKey && "sdfgpahejk".includes(e.key.toLowerCase())))
      e.preventDefault();
  }, true);

  // ---------- Nye utgaver ----------
  const sjekk = async () => {
    try {
      const svar = await fetch(`versjon.json?t=${Date.now()}`, { cache: "no-store" });
      const siste = (await svar.json()).versjon;
      if (siste && siste !== window.AH_VERSJON) side.ny = siste;
    } catch (feil) {}
    return side.ny;
  };
  side.lastNy = () => {
    // Bare ett forsøk per utgave, så siden aldri går i ring
    if (!side.ny || sessionStorage.ahHentet === side.ny) { side.ny = ""; return; }
    sessionStorage.ahHentet = side.ny;
    location.replace(`${location.pathname}?v=${encodeURIComponent(side.ny)}`);
  };
  sjekk().then(ny => { if (ny && !side.startet) side.lastNy(); });
  setInterval(sjekk, 3 * 60 * 1000);

  // ---------- Kontrolleren ----------
  // Viser hva nettleseren ser, så det er lett å finne ut hvor det stopper
  const visPute = () => {
    const felt = document.getElementById("pute");
    if (!felt || side.startet) return;
    let tekst = "Controller: not found yet. Press a button on it.";
    try {
      const alle = Array.from(navigator.getGamepads()).filter(p => p);
      if (alle.length > 0) tekst = alle.map(p => {
        const nede = p.buttons.map((k, n) => k.pressed ? n : -1).filter(n => n >= 0);
        return `Controller: ${p.id.slice(0, 60)} (${p.buttons.length} buttons, `
          + `${p.mapping || "unknown layout"})${nede.length ? " pressed: " + nede.join(" ") : ""}`;
      }).join("\n");
    } catch (feil) { tekst = "Controller: blocked by the browser."; }
    if (felt.textContent !== tekst) felt.textContent = tekst;
    requestAnimationFrame(visPute);
  };
  document.addEventListener("DOMContentLoaded", visPute);

  // ---------- Startskjermen ----------
  side.start = full => {
    side.startet = true;
    if (full) side.settFull(true);
    window.ahLyd.lyd.resume();
    document.getElementById("valg").hidden = true;
    document.getElementById("laster").hidden = false;
    document.getElementById("canvas").focus();
    if (side.erKlar) side.klar();
  };
  side.klar = () => {
    // Spillet kan bli klart før du trykker Play. Da venter siden på trykket.
    side.erKlar = true;
    const start = document.getElementById("start");
    if (side.startet && start) start.remove();
  };
  return side;
})();
