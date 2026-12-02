"use strict";
// Monumentos y hoteles emblemáticos del entorno urbano
const _LandmarkStrip = {
  createEiffelTowerAndBalloon(ctx, config = {}) {
    const { md, S2, frame, P, hw, addCollider } = ctx;
    if (!md || typeof frame !== "function") return;

    const sTrack = config.s ?? 4200;
    const dTrack = -(hw + 38.0);
    const parisI0 = md.ni;
    const mP = frame(sTrack, dTrack, 0, 0);
    md.push(mP);

    // TORRE EIFFEL
    md.mat(11);
    this.col(md, 0.92, 0.78, 0.42);
    for (const sx of [-16.0, 16.0]) {
      for (const sz of [-16.0, 16.0]) {
        md.cyl(
          sx,
          0.0,
          sz,
          2.8,
          sx * 0.45,
          52.0,
          sz * 0.45,
          1.8,
          8,
          true,
          true,
        );
      }
    }
    md.mat(6, 220, 0);
    this.col(md, 1.0, 0.85, 0.4);
    md.cyl(0.0, 28.0, 0.0, 18.0, 34.0, 18.0, 16, false, true);
    md.mat(2);
    this.col(md, 0.85, 0.72, 0.35);
    this.Bx(md, -14.0, 14.0, 50.0, 54.0, -14.0, 14.0);
    this.Bx(md, -8.0, 8.0, 94.0, 97.0, -8.0, 8.0);
    for (const sx of [-7.0, 7.0]) {
      for (const sz of [-7.0, 7.0]) {
        md.cyl(
          sx * 1.0,
          54.0,
          sz * 1.0,
          1.6,
          sx * 0.45,
          94.0,
          sz * 0.45,
          1.1,
          6,
          true,
          true,
        );
      }
    }
    md.cyl(0.0, 97.0, 0.0, 4.2, 155.0, 1.2, 8, true, true);
    md.cyl(0.0, 155.0, 0.0, 1.8, 165.0, 0.2, 6, true, true);
    md.mat(6, 255, 0);
    this.col(md, 1.0, 0.98, 0.9);
    md.cyl(0.0, 165.0, 0.0, 0.8, 167.5, 0.8, 8, true, true);

    // GLOBO AEROSTÁTICO
    const bCX = 32.0,
      bCY = 45.0,
      bCZ = 0.0;
    for (let f = 0; f < 12; f++) {
      md.mat(6, 250, 0);
      if (f % 3 === 0) this.col(md, 0.1, 0.45, 1.0);
      else if (f % 3 === 1) this.col(md, 0.96, 0.96, 0.98);
      else this.col(md, 1.0, 0.1, 0.15);
      md.cyl(bCX, bCY - 12.0, bCZ, 9.5, bCY + 12.0, 11.5, 8, true, true);
    }
    md.mat(6, 255, 0);
    this.col(md, 1.0, 0.85, 0.15);
    md.cyl(bCX, bCY - 14.5, bCZ, 12.0, bCY - 12.5, 12.0, 16, false, true);
    md.mat(2);
    this.col(md, 0.45, 0.35, 0.22);
    this.Bx(
      md,
      bCX - 3.0,
      bCX + 3.0,
      bCY - 22.0,
      bCY - 18.0,
      bCZ - 3.0,
      bCZ + 3.0,
    );
    md.mat(11);
    this.col(md, 0.2, 0.22, 0.25);
    md.cyl(bCX, 0.0, bCZ, 2.5, bCY - 22.0, 1.5, 8, true, true);
    md.pop();
    if (S2) S2.add(md, parisI0, 7, 5000);

    if (typeof addCollider === "function" && typeof P === "function") {
      const pP = P(sTrack, dTrack);
      addCollider(pP[0], pP[2], 20.0, 20.0, pP[3], pP[4], -pP[4], pP[3]);
    }
  },

  /**
   * 5. FUENTES DEL BELLAGIO (LAGO CON CHORROS DE AGUA ILUMINADOS Y GRADA VIP)
   */
  createBellagioFountains(ctx, config = {}) {
    const { mb, S1, frame, P, hw, addCollider } = ctx;
    if (!mb || typeof frame !== "function") return;

    const sTrack = config.s ?? 4700;
    const dTrack = hw + 10.0;
    const bellI0 = mb.ni;
    const mBel = frame(sTrack, dTrack, 0, 0);
    mb.push(mBel);

    mb.mat(2, 80, 80);
    this.col(mb, 0.18, 0.18, 0.22);
    this.Bx(mb, -35.0, 35.0, 0.0, 7.5, 0.0, 8.0);
    mb.mat(6, 200, 0);
    this.col(mb, 1.0, 0.92, 0.72);
    this.Bx(mb, -33.0, 33.0, 3.5, 4.2, -0.2, 0.2);
    this.Bx(mb, -33.0, 33.0, 7.0, 7.6, -0.2, 0.2);

    // LAGO DE LAS FUENTES DEL BELLAGIO (140 m x 65 m de agua detrás de la grada VIP)
    mb.mat(3, 40, 220);
    this.col(mb, 0.02, 0.08, 0.18);
    this.Bx(mb, -70.0, 70.0, 0.01, 0.05, 10.0, 74.0);
    mb.mat(2, 90, 80);
    this.col(mb, 0.88, 0.86, 0.82);
    this.Bx(mb, -72.0, 72.0, 0.0, 1.1, 9.0, 10.2);
    this.Bx(mb, -72.0, 72.0, 0.0, 1.1, 73.8, 75.0);

    // CHORROS DE AGUA ILUMINADOS:
    for (let wj = -58.0; wj <= 58.0; wj += 6.5) {
      const hJet = 35.0 + Math.abs(Math.sin(wj * 0.18)) * 42.0;
      mb.mat(6, 255, 0);
      this.col(mb, 0.95, 0.98, 1.0);
      mb.cyl(wj, 0.1, 28.0, 0.75, hJet, 0.25, 6, false, true);
      this.col(mb, 1.0, 0.9, 0.55);
      mb.cyl(wj, 0.1, 56.0, 0.65, hJet * 0.75, 0.22, 6, false, true);
    }
    mb.pop();
    if (S1) S1.add(mb, bellI0, 7, 4500);

    if (typeof addCollider === "function" && typeof P === "function") {
      const pB = P(sTrack, hw + 14.0);
      addCollider(pB[0], pB[2], 35.0, 4.0, pB[3], pB[4], -pB[4], pB[3]);
    }
  },

  /**
   * 6. THE VENETIAN RESORT & CAMPANARIO DE SAN MARCOS
   */
  createVenetianResort(ctx, config = {}) {
    const { mb, S1, frame, P, hw, addCollider } = ctx;
    if (!mb || typeof frame !== "function") return;

    const sTrack = config.s ?? 2400;
    const dTrack = -(hw + 38.0);
    const venI0 = mb.ni;
    const mVen = frame(sTrack, dTrack, 0, 0);
    mb.push(mVen);

    mb.mat(2, 90, 80);
    this.col(mb, 0.88, 0.82, 0.72);
    this.Bx(mb, -45.0, 45.0, 0.0, 32.0, -20.0, 20.0);
    mb.mat(6, 180, 0);
    this.col(mb, 1.0, 0.92, 0.75);
    for (let ar = -36.0; ar <= 36.0; ar += 12.0) {
      this.Bx(mb, ar - 4.0, ar + 4.0, 2.0, 10.0, 19.6, 20.5);
    }

    // CAMPANARIO DE SAN MARCOS
    mb.mat(2, 80, 60);
    this.col(mb, 0.78, 0.52, 0.38);
    this.Bx(mb, -6.0, 6.0, 0.0, 72.0, -28.0, -18.0);
    mb.mat(6, 220, 0);
    this.col(mb, 0.95, 0.95, 0.9);
    this.Bx(mb, -5.5, 5.5, 72.0, 82.0, -27.5, -18.5);
    mb.mat(2, 60, 40);
    this.col(mb, 0.22, 0.58, 0.46);
    mb.cyl(0.0, 82.0, -23.0, 6.0, 94.0, 0.1, 4, true, false);
    mb.mat(6, 255, 0);
    this.col(mb, 1.0, 0.85, 0.2);
    mb.cyl(0.0, 94.0, -23.0, 0.8, 97.5, 0.2, 6, true, true);
    mb.pop();
    if (S1) S1.add(mb, venI0, 7, 4000);

    if (typeof addCollider === "function" && typeof P === "function") {
      const pVenCenter = P(sTrack, dTrack);
      addCollider(
        pVenCenter[0],
        pVenCenter[2],
        45.0,
        20.0,
        pVenCenter[3],
        pVenCenter[4],
        -pVenCenter[4],
        pVenCenter[3],
      );
    }
  },

  /**
   * 7. HOTELES RESORT DEL STRIP (WYNN/ENCORE, CAESARS PALACE, THE COSMOPOLITAN)
   */
  createStripHotels(ctx) {
    const { mb, S1, frame, P, hw, addCollider } = ctx;
    if (!mb || typeof frame !== "function") return;

    // A. Wynn & Encore Las Vegas (s = 3620, 3720)
    const wynnI0 = mb.ni;
    for (const wS of [3620, 3720]) {
      const mW = frame(wS, hw + 42.0, 0, 0);
      mb.push(mW);
      mb.mat(2, 80, 180);
      this.col(mb, 0.38, 0.24, 0.14);
      this.Bx(mb, -28.0, 28.0, 0.0, 175.0, -14.0, 14.0);
      mb.mat(6, 180, 0);
      this.col(mb, 1.0, 0.9, 0.65);
      for (let y = 10; y < 165; y += 7) {
        this.Bx(mb, -27.0, 27.0, y, y + 3.0, -14.2, -13.8);
      }
      mb.mat(6, 255, 0);
      this.col(mb, 0.98, 0.98, 1.0);
      this.Bx(mb, -24.0, 24.0, 175.0, 179.0, -14.5, -13.5);
      mb.pop();
      if (typeof addCollider === "function" && typeof P === "function") {
        const pW = P(wS, hw + 42.0);
        addCollider(pW[0], pW[2], 28.0, 14.0, pW[3], pW[4], -pW[4], pW[3]);
      }
    }
    if (S1) S1.add(mb, wynnI0, 7, 4500);

    // B. Caesars Palace (s = 4150)
    const caesI0 = mb.ni;
    const mC = frame(4150, hw + 38.0, 0, 0);
    mb.push(mC);
    mb.mat(2, 90, 80);
    this.col(mb, 0.94, 0.94, 0.96);
    this.Bx(mb, -45.0, 45.0, 0.0, 42.0, -18.0, 18.0);
    mb.mat(2, 90, 60);
    this.col(mb, 0.96, 0.96, 0.98);
    for (let x = -40.0; x <= 40.0; x += 3.5) {
      mb.cyl(x, 0.0, -19.5, 0.65, 18.0, 0.55, 12, true, true);
    }
    mb.mat(2, 90, 80);
    this.col(mb, 0.94, 0.94, 0.96);
    this.Bx(mb, -42.0, 42.0, 18.0, 21.0, -21.0, -17.0);
    mb.mat(6, 240, 0);
    this.col(mb, 1.0, 0.88, 0.5);
    this.Bx(mb, -28.0, 28.0, 21.0, 29.0, -20.5, -18.0);
    mb.mat(2, 80, 80);
    this.col(mb, 0.9, 0.9, 0.94);
    this.Bx(mb, -35.0, 35.0, 42.0, 120.0, 0.0, 25.0);
    mb.pop();
    if (S1) S1.add(mb, caesI0, 7, 4500);
    if (typeof addCollider === "function" && typeof P === "function") {
      const pC = P(4150, hw + 38.0);
      addCollider(pC[0], pC[2], 45.0, 18.0, pC[3], pC[4], -pC[4], pC[3]);
    }

    // C. The Cosmopolitan (s = 4900, 5010)
    const cosmoI0 = mb.ni;
    for (const cS of [4900, 5010]) {
      const mCosmo = frame(cS, hw + 36.0, 0, 0);
      mb.push(mCosmo);
      mb.mat(2, 60, 140);
      this.col(mb, 0.11, 0.12, 0.15);
      this.Bx(mb, -22.0, 22.0, 0.0, 175.0, -16.0, 16.0);
      mb.mat(6, 255, 0);
      this.col(mb, 0.0, 0.85, 1.0);
      for (let y = 8; y < 172; y += 4.5) {
        this.Bx(mb, -22.4, 22.4, y, y + 0.35, -16.3, -15.8);
        this.Bx(mb, -22.4, 22.4, y, y + 0.35, 15.8, 16.3);
      }
      mb.pop();
      if (typeof addCollider === "function" && typeof P === "function") {
        const pCos = P(cS, hw + 36.0);
        addCollider(
          pCos[0],
          pCos[2],
          22.0,
          16.0,
          pCos[3],
          pCos[4],
          -pCos[4],
          pCos[3],
        );
      }
    }
    if (S1) S1.add(mb, cosmoI0, 7, 4500);
  },

  /**
   * 8. PADDOCK BUILDING OFICIAL F1 LAS VEGAS Y GRADA PRINCIPAL TRICOLOR
   */
};
if (typeof LandmarkFactory !== "undefined") Object.assign(LandmarkFactory, _LandmarkStrip);
