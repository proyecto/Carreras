"use strict";
/**
 * tools/track-editor/elevation-profile.js
 * Gráfico interactivo de perfil de elevación (Y) y herramientas rápidas de pendiente
 * para corredores de entrada/salida de boxes y muros personalizados.
 * Responsabilidad Única (SRP):
 * - Dibujar la curva de cotas Y de una polilínea 3D destacando el nodo activo y la cota de pista.
 * - Ofrecer acciones de 1 clic para aplanar en rampa lineal, suavizar cuestas o igualar a la pista.
 */

import { projectXZ } from "./track-math.js";

/**
 * Construye el widget de perfil de elevación Y + botones de corrección de cuestas.
 * @param {object} trk - Circuito JSON.
 * @param {Array<number[]>} points - Lista de puntos [x, z, y, ...].
 * @param {number} activeIdx - Índice del nodo seleccionado.
 * @param {function(number): void} onSelectIdx - Callback al clicar otro nodo en la gráfica.
 * @param {function(): void} onMutate - Callback tras modificar cotas Y.
 * @param {{ isPitCorridor?: boolean }} [opts] - Opciones adicionales.
 * @returns {HTMLDivElement} Contenedor listo para insertar en el Inspector.
 */
export function buildElevationProfileWidget(trk, points, activeIdx, onSelectIdx, onMutate, opts = {}) {
  const wrap = document.createElement("div");
  wrap.className = "elev-widget";

  const title = document.createElement("div");
  title.className = "cat-title";
  title.textContent = "Perfil de Elevación (Cuestas Y)";
  wrap.appendChild(title);

  const cvs = document.createElement("canvas");
  cvs.width = 276;
  cvs.height = 104;
  cvs.style.cssText = "width:100%;height:104px;background:#0d1117;border:1px solid #2a3342;border-radius:5px;cursor:pointer;";
  wrap.appendChild(cvs);

  const ys = points.map((p) => (Number.isFinite(p[2]) ? p[2] : projectXZ(trk, p[0], p[1]).y));
  const trackYs = points.map((p) => projectXZ(trk, p[0], p[1]).y);
  const allY = [...ys, ...trackYs];
  const minY = Math.min(...allY) - 0.5;
  const maxY = Math.max(...allY) + 0.5;
  const spanY = Math.max(1.0, maxY - minY);

  const g = cvs.getContext("2d");
  const padL = 32, padR = 8, padT = 10, padB = 18;
  const plotW = cvs.width - padL - padR;
  const plotH = cvs.height - padT - padB;
  const xAt = (i) => padL + (i / Math.max(1, points.length - 1)) * plotW;
  const yAt = (v) => padT + (1 - (v - minY) / spanY) * plotH;

  // Etiquetas de cota min/max
  g.fillStyle = "#8b98ab";
  g.font = "10px ui-monospace, monospace";
  g.fillText(`${maxY.toFixed(1)}m`, 2, padT + 6);
  g.fillText(`${minY.toFixed(1)}m`, 2, padT + plotH);

  // Curva de referencia de la pista principal (línea gris discontinua)
  g.strokeStyle = "rgba(148,163,184,0.45)";
  g.setLineDash([3, 3]);
  g.beginPath();
  trackYs.forEach((v, i) => {
    if (i === 0) g.moveTo(xAt(i), yAt(v));
    else g.lineTo(xAt(i), yAt(v));
  });
  g.stroke();
  g.setLineDash([]);

  // Curva real del corredor/muro
  g.strokeStyle = "#38bdf8";
  g.lineWidth = 2;
  g.beginPath();
  ys.forEach((v, i) => {
    if (i === 0) g.moveTo(xAt(i), yAt(v));
    else g.lineTo(xAt(i), yAt(v));
  });
  g.stroke();

  // Puntos clicables
  ys.forEach((v, i) => {
    g.beginPath();
    g.arc(xAt(i), yAt(v), i === activeIdx ? 4.5 : 2.2, 0, Math.PI * 2);
    g.fillStyle = i === activeIdx ? "#facc15" : "#38bdf8";
    g.fill();
  });

  cvs.addEventListener("click", (e) => {
    const rect = cvs.getBoundingClientRect();
    const mx = ((e.clientX - rect.left) / rect.width) * cvs.width;
    const idx = Math.max(0, Math.min(points.length - 1, Math.round(((mx - padL) / plotW) * (points.length - 1))));
    onSelectIdx(idx);
  });

  // Botones de corrección rápida de cuestas
  const row = document.createElement("div");
  row.className = "btn-row";
  row.style.marginTop = "6px";

  const makeBtn = (label, fn) => {
    const b = document.createElement("button");
    b.textContent = label;
    b.addEventListener("click", () => { fn(); onMutate(); });
    return b;
  };

  row.append(
    makeBtn("Rampa lineal (0→fin)", () => {
      const y0 = ys[0], y1 = ys[ys.length - 1];
      for (let i = 0; i < points.length; i++) {
        const t = i / Math.max(1, points.length - 1);
        points[i][2] = Number((y0 + (y1 - y0) * t).toFixed(2));
      }
    }),
    makeBtn("Suavizar cuestas", () => {
      let cur = ys.slice();
      for (let pass = 0; pass < 4; pass++) {
        cur = [cur[0], ...cur.slice(1, -1).map((_, k) => 0.25 * cur[k] + 0.5 * cur[k + 1] + 0.25 * cur[k + 2]), cur[cur.length - 1]];
      }
      for (let i = 0; i < points.length; i++) points[i][2] = Number(cur[i].toFixed(2));
    }),
    makeBtn("Igualar a pista", () => {
      for (let i = 0; i < points.length; i++) points[i][2] = Number(trackYs[i].toFixed(2));
    }),
  );
  wrap.appendChild(row);

  if (opts.isPitCorridor) {
    const wallRow = document.createElement("div");
    wallRow.className = "btn-row";
    wallRow.style.marginTop = "4px";
    wallRow.append(
      makeBtn("Muro int: Sí", () => points.forEach((p) => { p[5] = 1; })),
      makeBtn("Muro int: No", () => points.forEach((p) => { p[5] = 0; })),
      makeBtn("Muro ext: Sí", () => points.forEach((p) => { p[6] = 1; })),
      makeBtn("Muro ext: No", () => points.forEach((p) => { p[6] = 0; })),
    );
    wrap.appendChild(wallRow);
  }
  return wrap;
}
