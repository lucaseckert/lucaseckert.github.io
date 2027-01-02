import * as maplibregl from "./maplibre/maplibre-gl.js";
maplibregl.setWorkerUrl(new URL("./maplibre/maplibre-gl-worker.js", import.meta.url).href);

// Header video: stays on its still image for visitors who ask for less motion
(() => {
  const video = document.querySelector("video.hero-image");
  if (video && matchMedia("(prefers-reduced-motion: reduce)").matches) {
    video.autoplay = false;
    video.pause();
  }
})();

// Interactive fieldwork map. All the content comes from data/*.csv.
(async () => {
  const COLOURS = { benthic: "#5fae4b", limnetic: "#3f8fd2", stream: "#e8a33a" };
  // "wide" is the area the Zoom out button shows, as [west, south], [east, north]
  const REGIONS = {
    "Alaska": {
      wide: [[-188, 51], [-130, 71.5]], // All of Alaska, including the Aleutian Islands
      intro: "In 2019, we introduced stickleback from eight source lakes into nine lakes on the Kenai Peninsula, as part of restoring those lakes after invasive fish were removed. Four sources have <em>benthic</em> fish, which feed along the bottom, and four have <em>limnetic</em> fish, which feed in open water. Three lakes received benthic fish, four received limnetic fish, and two received both. More than 12,000 fish in total were introduced to these lakes.",
      land: "These sites are on the traditional and current lands of the Dena’ina Peoples, as well as private land.",
    },
    "Haida Gwaii": {
      wide: [[-133.4, 48.2], [-122.5, 54.4]], // Haida Gwaii to Vancouver Island
      intro: "Beginning in 1993, Tom Reimchen moved “giant” stickleback from two large, dark lakes into three tiny, fishless ponds nearby. We are revisiting these sites to understand how the fish have adapted over time. We are also studying the stream populations connected to the source lakes to see whether this natural divergence between lake and stream populations can predict what happens in the ponds.",
      land: "These sites are on Haida Gwaii, the homeland of the Haida Nation.",
    },
  };

  const root = document.querySelector(".fieldwork");
  const $ = (s) => root.querySelector(s);
  const panel = $(".fw-panel");

  // Reads a CSV file, including quoted text with commas
  const readCsv = async (name) => {
    const response = await fetch(`data/${name}.csv`);
    if (!response.ok) throw new Error(`${name}.csv: ${response.status}`);
    const rows = (await response.text()).trim().split(/\r?\n/).map((line) =>
      [...line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)].map((m) => m[1]?.replace(/""/g, '"') ?? m[2]));
    const head = rows.shift();
    return rows.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ""])));
  };

  let lakes, moves, events;
  try {
    [lakes, moves, events] = await Promise.all(["lakes", "introductions", "timeline"].map(readCsv));
  } catch (error) {
    panel.textContent = "Sorry, the map data could not be loaded.";
    throw error;
  }
  const byId = new Map(lakes.map((l) => [l.id, Object.assign(l, { at: [+l.lon, +l.lat] })]));

  // Streams are listed as an inlet or outlet, and are joined to the lake in the same system
  for (const l of lakes.filter((l) => ["inlet", "outlet"].includes(l.role))) {
    l.flow = l.role;
    l.role = "stream";
    moves.push({ from: l.id, to: lakes.find((o) => o.system === l.system && o.role === "source").id });
  }

  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const MAX_ZOOM = 16;
  const esri = (name, attribution) => ({
    type: "raster", tileSize: 256, maxzoom: MAX_ZOOM + 1, attribution,
    tiles: [`https://server.arcgisonline.com/ArcGIS/rest/services/${name}/MapServer/tile/{z}/{y}/{x}`],
  });
  const routes = (id, color, width, opacity) => ({
    id, type: "line", source: "routes", layout: { "line-cap": "round", "line-join": "round" },
    paint: { "line-color": color, "line-width": width, "line-opacity": opacity },
  });

  let map;
  try {
    map = new maplibregl.Map({
      container: "fw-map",
      style: {
        version: 8,
        sources: {
          Satellite: esri("World_Imagery", "Imagery © Esri, Maxar, Earthstar Geographics"),
          Map: esri("World_Topo_Map", "Map © Esri and contributors"),
          routes: { type: "geojson", data: { type: "FeatureCollection", features: [] } },
        },
        layers: [
          { id: "background", type: "background", paint: { "background-color": "#26332f" } },
          { id: "Satellite", type: "raster", source: "Satellite" },
          { id: "Map", type: "raster", source: "Map", layout: { visibility: "none" } },
          routes("route-edges", "#fff", ["case", ["get", "active"], 6, 4], 0.55),
          routes("route-lines", ["get", "colour"], ["case", ["get", "active"], 3.5, 2], 1),
        ],
      },
      center: [-150.5, 61], zoom: 6, minZoom: 1.5, maxZoom: MAX_ZOOM,
      dragRotate: false, pitchWithRotate: false, touchPitch: false, attributionControl: false,
    });
  } catch (error) {
    panel.textContent = "Sorry, this browser can't show the map.";
    throw error;
  }
  map.touchZoomRotate.disableRotation();
  map.keyboard.disableRotation();
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-left");

  // Zoom out / Zoom in button, beside + and -
  const wideButton = document.createElement("button");
  wideButton.type = "button";
  wideButton.className = "maplibregl-ctrl fw-button fw-wide";
  wideButton.dataset.wide = "";
  wideButton.textContent = "Zoom out";
  map.addControl({ onAdd: () => wideButton, onRemove: () => wideButton.remove() }, "top-left");

  map.addControl(new maplibregl.ScaleControl(), "bottom-left");
  map.addControl(new maplibregl.AttributionControl({ compact: false }), "bottom-right");

  // Satellite / map switch
  map.addControl({
    onAdd() {
      this.box = document.createElement("div");
      this.box.className = "maplibregl-ctrl maplibregl-ctrl-group fw-layers";
      this.box.innerHTML = ["Satellite", "Map"].map((name, i) =>
        `<label><input type="radio" name="fw-layer" value="${name}"${i ? "" : " checked"}> ${name}</label>`).join("");
      this.box.addEventListener("change", (event) => {
        for (const name of ["Satellite", "Map"]) map.setLayoutProperty(name, "visibility", name === event.target.value ? "visible" : "none");
      });
      return this.box;
    },
    onRemove() { this.box.remove(); },
  }, "top-right");

  // If the page is already scrolling when the pointer reaches the map, let it carry on
  const box = map.getContainer();
  let pageMoved = -1000;
  addEventListener("wheel", (event) => { if (!box.contains(event.target)) pageMoved = event.timeStamp; }, { passive: true });
  box.addEventListener("wheel", (event) => {
    map.scrollZoom.setZoomRate(event.ctrlKey ? 1 / 35 : 1 / 100); // Pinching sends much smaller movements than scrolling
    if (event.ctrlKey || event.timeStamp - pageMoved >= 250) return;
    pageMoved = event.timeStamp;
    event.stopPropagation();
  }, { capture: true, passive: true });
  // Safari on a Mac reports trackpad pinching in its own way
  if (!navigator.maxTouchPoints) {
    let start, around;
    box.addEventListener("gesturestart", (event) => {
      event.preventDefault();
      const edge = box.getBoundingClientRect();
      start = map.getZoom();
      around = map.unproject([event.clientX - edge.left, event.clientY - edge.top]);
    });
    box.addEventListener("gesturechange", (event) => {
      event.preventDefault();
      map.easeTo({ zoom: start + Math.log2(event.scale), around, duration: 0 });
    });
  }

  let region = "Alaska", selected = null, homeZoom = 0;
  const isWide = () => map.getZoom() < homeZoom - 1.5; // Zoomed out well past the region's usual view
  const here = () => lakes.filter((l) => l.region === region);
  const current = () => moves.filter((m) => byId.get(m.from).region === region);
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

  const boundsOf = (list) => list.reduce((b, l) => b.extend(l.at), new maplibregl.LngLatBounds());
  // The padding keeps lakes clear of the buttons on the map
  const padding = () => ({ top: 70, bottom: 95, left: 65, right: 65 });
  const show = (list, maxZoom = 14, jump = calm) =>
    map.fitBounds(boundsOf(list), { padding: padding(), maxZoom, duration: jump ? 0 : 1100 });

  // Lakes too close together to tell apart share one numbered marker until you zoom in
  const grouped = () => {
    // Zoomed right out, one dot marks the whole study system
    if (isWide()) return [{ role: "system", lakes: here(), at: boundsOf(here()).getCenter().toArray(), key: here().map((l) => l.id).join() }];
    const groups = [], scale = 512 * 2 ** map.getZoom();
    // Streams are so close to their lakes that they only show once you zoom in
    const streams = map.getZoom() > homeZoom + 1.5;
    for (const lake of here().filter((l) => l.role !== "stream" || streams || l.id === selected)) {
      const { x, y } = maplibregl.MercatorCoordinate.fromLngLat(lake.at);
      const group = groups.find((g) => g.role === lake.role && Math.hypot(g.x - x, g.y - y) * scale < 26);
      if (group) group.lakes.push(lake);
      else groups.push({ role: lake.role, x, y, lakes: [lake] });
    }
    for (const g of groups) {
      g.at = g.lakes.length > 1 ? boundsOf(g.lakes).getCenter().toArray() : g.lakes[0].at;
      g.key = g.lakes.map((l) => l.id).join();
    }
    return groups;
  };

  const curve = (from, to) => {
    const p = maplibregl.MercatorCoordinate.fromLngLat(from), q = maplibregl.MercatorCoordinate.fromLngLat(to);
    const dx = q.x - p.x, dy = q.y - p.y;
    const cx = (p.x + q.x) / 2 - dy * 0.14, cy = (p.y + q.y) / 2 + dx * 0.14;
    return Array.from({ length: 49 }, (_, i) => {
      const t = i / 48, u = 1 - t;
      return new maplibregl.MercatorCoordinate(u * u * p.x + 2 * u * t * cx + t * t * q.x, u * u * p.y + 2 * u * t * cy + t * t * q.y).toLngLat().toArray();
    });
  };

  const fill = (ecotypes) => ecotypes.length > 1
    ? `linear-gradient(90deg, ${COLOURS.benthic} 50%, ${COLOURS.limnetic} 50%)` : COLOURS[ecotypes[0]];
  // In Haida Gwaii the colours show lakes (blue) and ponds (green) instead of fish types
  const kinds = (lake) => lake.region === "Haida Gwaii" && lake.role === "recipient" ? ["benthic"] : lake.ecotype === "both" ? ["benthic", "limnetic"] : [lake.ecotype];

  // Close up, every route at once is a tangle, so only the selected lake's are drawn
  const closeUp = () => region === "Alaska" && map.getZoom() >= 9.5;
  const markers = new Map();
  let drawn = "";

  const draw = (groups = grouped()) => {
    drawn = groups.map((g) => g.key).join("|") + closeUp() + isWide();
    const groupOf = (id) => groups.find((g) => g.lakes.some((l) => l.id === id));
    const linked = new Set(selected ? [selected] : []);
    const paths = new Map();
    for (const m of isWide() ? [] : current()) {
      const active = m.from === selected || m.to === selected;
      if (active) linked.add(m.from).add(m.to);
      if (selected ? !active : closeUp()) continue;
      const from = groupOf(m.from), to = groupOf(m.to);
      if (!from || !to) continue;
      paths.set(`${m.from}>${to.key}`, {
        type: "Feature", properties: { colour: COLOURS[byId.get(m.from).ecotype], active },
        geometry: { type: "LineString", coordinates: curve(from.at, to.at) },
      });
    }
    map.getSource("routes")?.setData({ type: "FeatureCollection", features: [...paths.values()] });

    // Markers that are still needed stay in place, so they don't flicker
    for (const [key, marker] of markers) if (!groups.some((g) => g.key === key)) { marker.remove(); markers.delete(key); }
    for (const g of groups) {
      const one = g.lakes.length === 1 ? g.lakes[0] : null;
      if (!markers.has(g.key)) {
        const label = one ? one.name : g.role === "system" ? "Study sites" : `${g.lakes.length} ${g.role === "source" ? "source lakes" : g.role === "stream" ? "streams" : region === "Alaska" ? "introduction lakes" : "ponds"}`;
        const ecotypes = [...new Set(g.lakes.flatMap(kinds))].sort();
        const side = one ? one.label_side : g.role === "source" ? "bottom" : "right";
        const element = document.createElement("button");
        element.type = "button";
        element.className = `fw-marker ${g.role}${one || g.role === "system" ? "" : " several"}`;
        if (one) element.dataset.lake = one.id; else element.dataset.group = g.key;
        element.innerHTML = `<b style="background:${g.role === "system" ? "#d8432b" : fill(ecotypes)}">${one || g.role === "system" ? "" : `<span>${g.lakes.length}</span>`}</b><span class="fw-label ${side}">${esc(label)}</span>`;
        markers.set(g.key, new maplibregl.Marker({ element, subpixelPositioning: true }).setLngLat(g.at).addTo(map));
        element.setAttribute("aria-label", label);
      }
      const { classList } = markers.get(g.key).getElement();
      classList.toggle("dim", Boolean(selected) && !g.lakes.some((l) => linked.has(l.id)));
      classList.toggle("selected", g.lakes.some((l) => l.id === selected));
    }
  };

  // A lake's photos come from the photo and fish_photo columns in lakes.csv, with a placeholder until there is one.
  // Without a fish photo, nothing is shown. Haida Gwaii ponds and streams without a photo borrow their source lake's, with a caption.
  // The photo_caption column sets a caption of your own.
  // Fish photos saved as .png are cutouts with a transparent background, shown without a frame.
  // A .mp4 plays as a silent loop, and needs a still image with the same name ending in .jpg.
  const picture = (file, kind, alt, text) => file.endsWith(".mp4")
    ? `<video class="fw-photo of-video" src="${esc(file)}" poster="${esc(file.replace(/mp4$/, "jpg"))}" aria-label="${esc(alt)}" ${calm ? "" : "autoplay"} muted loop playsinline controls></video>`
    : file
    ? `<img class="fw-photo ${kind}" src="${esc(file)}" alt="${esc(alt)}">`
    : `<div class="fw-photo ${kind}">${text}</div>`;

  const write = () => {
    if (!selected) {
      const { benthic, limnetic, stream } = COLOURS;
      const key = region === "Alaska"
        ? [["source", benthic, "Benthic fish"], ["source", limnetic, "Limnetic fish"], ["source open", "", "Source lake"], ["recipient open", "", "Introduction lake"]]
        : [["source", limnetic, "Source lake"], ["recipient", benthic, "Introduction pond"], ["stream", stream, "Stream"]];
      panel.innerHTML = `<h2>${region}</h2><p>${REGIONS[region].intro}</p>
        <ul class="fw-key" aria-label="Legend">${key.map(([shape, colour, text]) =>
          `<li><i class="${shape}"${colour && ` style="background:${colour}"`}></i>${text}</li>`).join("")}</ul>
        <p class="fw-small fw-land">${REGIONS[region].land}</p>`;
      return;
    }
    const lake = byId.get(selected);
    const type = lake.flow ? `${lake.flow === "inlet" ? "Inlet" : "Outlet"} stream` : lake.role === "source" ? "Source lake" : region === "Alaska" ? "Introduction lake" : "Introduction pond";
    const place = { "Kenai": "Kenai Peninsula", "Mat-Su": "Matanuska-Susitna" }[lake.area] ?? region;
    const pictured = !lake.photo && lake.system && lakes.find((l) => l.system === lake.system && l.role === "source") || lake;
    const caption = pictured.photo_caption || (pictured === lake ? "" : `${pictured.name} (source lake)`);
    const ecotype = lake.ecotype === "both" ? "Benthic and limnetic" : lake.ecotype[0].toUpperCase() + lake.ecotype.slice(1);
    panel.innerHTML = `<button type="button" class="fw-back" data-back>← All lakes</button>
      <h2>${esc(lake.name)}</h2>
      <dl><dt>Type</dt><dd>${type}</dd>
        <dt>Region</dt><dd>${place}</dd>
        ${region === "Alaska" ? `<dt>Ecotype</dt><dd>${ecotype}</dd>` : ""}</dl>
      ${picture(pictured.photo, "", caption || pictured.name, "Lake photo")}
      ${caption && `<p class="fw-small fw-caption">${esc(caption)}</p>`}
      ${lake.fish_photo && picture(lake.fish_photo, lake.fish_photo.endsWith(".png") ? "cutout" : "of-fish", `Stickleback from ${lake.name}`)}`;
  };

  // Places the zoom buttons go to. In Haida Gwaii there is one for each "system" in lakes.csv,
  // which covers a lake and everything connected to it.
  const views = () => {
    if (region === "Alaska") {
      const all = here().filter((l) => l.role === "recipient");
      return [
        { name: "Zoom to the introduction lakes", lakes: all },
        { name: "Zoom further", lakes: all.filter((l) => l.id !== "LO") }, // Loon Lake is away from the others
      ];
    }
    return [...new Set(here().map((l) => l.system).filter(Boolean))].map((system) =>
      ({ name: `Zoom to ${system}`, lakes: here().filter((l) => l.system === system) }));
  };

  const zoomButtons = () => {
    wideButton.textContent = isWide() ? "Zoom in" : "Zoom out";
    const zoom = map.getZoom(), edges = map.getBounds(), zoomedIn = zoom > homeZoom + 0.75;
    const inView = (view) => view.lakes.every((l) => edges.contains(l.at));
    const reached = (view) => zoomedIn && inView(view) &&
      zoom > map.cameraForBounds(boundsOf(view.lakes), { padding: padding(), maxZoom: 14 }).zoom - 0.5;
    let offer = views().filter((view) => !reached(view));
    // Alaska goes in two steps, so only the next one is offered
    if (region === "Alaska") {
      const [all, close] = views();
      offer = reached(close) ? [] : zoomedIn && inView(close) ? [close] : [all];
    }
    const html = offer.map((view) => `<button type="button" class="fw-button" data-zoom="${view.lakes.map((l) => l.id).join()}">${esc(view.name)}</button>`).join("")
      + (zoomedIn ? '<button type="button" class="fw-button" data-out>Zoom back out</button>' : "");
    const holder = $(".fw-zooms");
    if (holder.dataset.now === html) return;
    const focused = holder.contains(document.activeElement);
    holder.dataset.now = html;
    holder.innerHTML = html;
    if (focused) holder.querySelector("button")?.focus({ preventScroll: true });
  };

  const select = (id, move = false) => {
    selected = id;
    write();
    panel.scrollTop = 0;
    if (id && move) {
      const { x, y } = map.project(byId.get(id).at), { clientWidth: w, clientHeight: h } = box;
      if (x < w * 0.08 || x > w * 0.92 || y < h * 0.08 || y > h * 0.92) map.panTo(byId.get(id).at, { duration: calm ? 0 : 600 });
    }
    draw();
  };

  const timeline = () => {
    $(".fw-timeline").innerHTML = events.filter((e) => e.region === region).map((e) =>
      `<li><b>${e.year}</b><span>${esc(e.title).replace(/\(.*?\)/g, "<span>$&</span>")}</span></li>`).join("");
  };

  const setRegion = (name) => {
    region = name;
    $(".fw-regions").innerHTML = Object.keys(REGIONS).map((r) =>
      `<button type="button" data-region="${r}" aria-pressed="${r === region}">${r}</button>`).join("");
    timeline();
    select(null);
    show(here(), 11, true);
    homeZoom = map.getZoom();
    zoomButtons();
    draw();
  };

  root.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    const { region: r, lake, group, zoom } = button.dataset;
    if (r) { setRegion(r); $(`[data-region="${r}"]`).focus(); }
    else if (lake) select(lake, true);
    else if (group) show(group.split(",").map((id) => byId.get(id)));
    else if ("back" in button.dataset) select(null);
    else if (zoom) show(zoom.split(",").map((id) => byId.get(id)));
    else if ("out" in button.dataset) show(here(), 11);
    else if ("wide" in button.dataset) {
      if (isWide()) show(here(), 11);
      else map.fitBounds(REGIONS[region].wide, { padding: { top: 50, bottom: 50, left: 10, right: 10 }, duration: calm ? 0 : 1100 });
    }
  });

  // When zoomed right out, + heads for the study sites instead of the middle of the map
  box.addEventListener("click", (event) => {
    if (!event.target.closest(".maplibregl-ctrl-zoom-in") || !isWide()) return;
    event.stopPropagation();
    map.easeTo({ center: boundsOf(here()).getCenter(), zoom: map.getZoom() + 1, duration: calm ? 0 : 500 });
  }, { capture: true });

  map.on("zoom", () => {
    const groups = grouped();
    if (groups.map((g) => g.key).join("|") + closeUp() + isWide() !== drawn) draw(groups);
  });
  map.on("move", zoomButtons);
  map.once("style.load", () => draw());

  // A link such as fieldwork-map/#TL opens the map on that lake
  const asked = byId.get(location.hash.slice(1));
  setRegion(asked?.region ?? region);
  if (asked) {
    select(asked.id);
    $(".fw-regions").scrollIntoView({ block: "start" });
  }
})();
