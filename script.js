const canvas = document.getElementById('danceFloorCanvas');
const ctx = canvas.getContext('2d');

const danceabilitySlider = document.getElementById('danceabilitySlider');
const energySlider = document.getElementById('energySlider');
const valenceSlider = document.getElementById('valenceSlider');
const popularitySlider = document.getElementById('popularitySlider');

const danceabilityValue = document.getElementById('danceabilityValue');
const energyValue = document.getElementById('energyValue');
const valenceValue = document.getElementById('valenceValue');
const popularityValue = document.getElementById('popularityValue');

const matchCountEl = document.getElementById('matchCount');
const matchShareEl = document.getElementById('matchShare');
const avgPopularityEl = document.getElementById('avgPopularity');
const changeSummaryEl = document.getElementById('changeSummary');
const insightTextEl = document.getElementById('insightText');
const vibeLineEl = document.getElementById('vibeLine');
const evidenceLineEl = document.getElementById('evidenceLine');

const HIGHLIGHT_TOLERANCE = 0.22;
const GHOST_FADE_MS = 900;

function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
}

function clamp01(value) {
    return clamp(Number(value) || 0, 0, 1);
}

function format01(value) {
    return Number(value).toFixed(2);
}

function signed(n) {
    return n > 0 ? `+${n}` : String(n);
}

function levelLabel(value) {
    if (value < 0.33) {
        return 'low';
    }
    if (value < 0.66) {
        return 'medium';
    }
    return 'high';
}

function moodLabel(valence) {
    if (valence < 0.33) {
        return 'cool / darker mood';
    }
    if (valence < 0.66) {
        return 'balanced mood';
    }
    return 'warm / brighter mood';
}

function valenceColor(valence, alpha) {
    const hue = 220 - Math.round(180 * valence); // blue -> yellow
    return `hsla(${hue}, 95%, 60%, ${alpha})`;
}

if (!Array.isArray(musicData) || musicData.length === 0) {
    insightTextEl.textContent = 'No data to plot.';
} else {
    const pointCount = musicData.length;
    const data = new Array(pointCount);
    for (let i = 0; i < pointCount; i += 1) {
        const row = musicData[i] || {};
        data[i] = {
            d: clamp01(row.danceability),
            e: clamp01(row.energy),
            v: clamp01(row.valence),
            p: clamp(Number(row.popularity) || 0, 0, 100),
            x: 0,
            y: 0
        };
    }

    let baseLayer = null;
    let currentSelection = [];
    let ghostSelection = [];
    let ghostStart = 0;
    let lastTargets = null;
    let lastCount = 0;
    let lastAvgPop = 0;
    let rafPending = false;

    function resizeCanvas() {
        const rect = canvas.getBoundingClientRect();
        canvas.width = Math.max(1, Math.floor(rect.width));
        canvas.height = Math.max(1, Math.floor(rect.height));

        const w = canvas.width;
        const h = canvas.height;
        for (let i = 0; i < data.length; i += 1) {
            data[i].x = data[i].d * w;
            data[i].y = (1 - data[i].e) * h;
        }
        buildBaseLayer();
        drawFrame();
    }

    function buildBaseLayer() {
        const off = document.createElement('canvas');
        off.width = canvas.width;
        off.height = canvas.height;
        const bctx = off.getContext('2d');
        bctx.clearRect(0, 0, off.width, off.height);

        for (let i = 0; i < data.length; i += 1) {
            const pt = data[i];
            bctx.fillStyle = valenceColor(pt.v, 0.12);
            bctx.beginPath();
            bctx.arc(pt.x, pt.y, 1.4, 0, Math.PI * 2);
            bctx.fill();
        }
        baseLayer = off;
    }

    function renderSelection(selection, alphaScale) {
        for (let i = 0; i < selection.length; i += 1) {
            const item = selection[i];
            const pt = data[item.index];
            const strength = item.strength;
            const glowAlpha = (0.12 + strength * 0.28) * alphaScale;
            const coreAlpha = (0.35 + strength * 0.55) * alphaScale;
            const radius = 2 + strength * 3 + pt.p / 55;

            ctx.fillStyle = valenceColor(pt.v, glowAlpha);
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, radius * 2.1, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = valenceColor(pt.v, coreAlpha);
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, radius, 0, Math.PI * 2);
            ctx.fill();
        }
    }

    function drawFrame() {
        if (!baseLayer) {
            return;
        }
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(baseLayer, 0, 0);

        if (ghostSelection.length > 0) {
            const elapsed = performance.now() - ghostStart;
            const t = clamp(1 - elapsed / GHOST_FADE_MS, 0, 1);
            renderSelection(ghostSelection, t * 0.8);
            if (t <= 0) {
                ghostSelection = [];
            } else {
                requestAnimationFrame(drawFrame);
            }
        }

        renderSelection(currentSelection, 1);
    }

    function updateInsights(targets, matchCount, avgPop) {
        const matchShare = pointCount > 0 ? ((matchCount / pointCount) * 100) : 0;

        danceabilityValue.textContent = format01(targets.d);
        energyValue.textContent = format01(targets.e);
        valenceValue.textContent = format01(targets.v);
        popularitySlider.value = String(avgPop);
        popularityValue.textContent = String(avgPop);
        matchCountEl.textContent = matchCount.toLocaleString();
        matchShareEl.textContent = `${matchShare.toFixed(1)}%`;
        avgPopularityEl.textContent = String(avgPop);

        vibeLineEl.textContent =
            `Current profile: ${levelLabel(targets.d)} danceability, ${levelLabel(targets.e)} energy, ${moodLabel(targets.v)}.`;

        if (!lastTargets) {
            changeSummaryEl.textContent = 'Initial view';
            insightTextEl.textContent = `Dance floor initialized. ${matchCount.toLocaleString()} songs match this vibe zone.`;
            evidenceLineEl.textContent =
                `Evidence read: selected zone covers ${matchShare.toFixed(1)}% of all songs with average popularity ${avgPop}.`;
            return;
        }

        const countDelta = matchCount - lastCount;
        const popDelta = avgPop - lastAvgPop;
        changeSummaryEl.textContent = `Songs ${signed(countDelta)} | Popularity ${signed(popDelta)}`;

        const parts = [];
        if (Math.abs(targets.d - lastTargets.d) >= 0.01) {
            parts.push(targets.d > lastTargets.d ? 'more danceable zone' : 'less danceable zone');
        }
        if (Math.abs(targets.e - lastTargets.e) >= 0.01) {
            parts.push(targets.e > lastTargets.e ? 'higher-energy area' : 'lower-energy area');
        }
        if (Math.abs(targets.v - lastTargets.v) >= 0.01) {
            parts.push(targets.v > lastTargets.v ? 'warmer mood lighting' : 'cooler mood lighting');
        }
        const moveText = parts.length > 0 ? `You moved toward ${parts.join(', ')}.` : 'You kept the sliders near the same vibe.';
        const densityText = countDelta >= 0
            ? `Matching crowd grew by ${Math.abs(countDelta).toLocaleString()} songs.`
            : `Matching crowd shrank by ${Math.abs(countDelta).toLocaleString()} songs.`;
        const popText = popDelta >= 0
            ? `Average crowd response rose by ${Math.abs(popDelta)}.`
            : `Average crowd response dropped by ${Math.abs(popDelta)}.`;

        insightTextEl.textContent = `${moveText} ${densityText} ${popText}`;
        evidenceLineEl.textContent =
            `Pattern evidence: ${matchCount.toLocaleString()} songs (${matchShare.toFixed(1)}%) currently fit this combination.`;
    }

    function computeSelection(targets) {
        const selected = [];
        let popSum = 0;

        for (let i = 0; i < data.length; i += 1) {
            const pt = data[i];
            const dd = pt.d - targets.d;
            const ee = pt.e - targets.e;
            const vv = pt.v - targets.v;
            const dist = Math.sqrt(dd * dd + ee * ee + vv * vv);
            const score = 1 - dist / HIGHLIGHT_TOLERANCE;
            if (score > 0) {
                const strength = clamp(score, 0, 1);
                selected.push({ index: i, strength });
                popSum += pt.p;
            }
        }

        const avgPop = selected.length > 0 ? Math.round(popSum / selected.length) : 0;
        return { selected, avgPop };
    }

    function updateSelection() {
        const targets = {
            d: clamp01(danceabilitySlider.value),
            e: clamp01(energySlider.value),
            v: clamp01(valenceSlider.value)
        };

        const result = computeSelection(targets);
        ghostSelection = currentSelection;
        ghostStart = performance.now();
        currentSelection = result.selected;

        updateInsights(targets, currentSelection.length, result.avgPop);
        drawFrame();

        lastTargets = targets;
        lastCount = currentSelection.length;
        lastAvgPop = result.avgPop;
    }

    function requestUpdate() {
        if (rafPending) {
            return;
        }
        rafPending = true;
        requestAnimationFrame(() => {
            rafPending = false;
            updateSelection();
        });
    }

    danceabilitySlider.addEventListener('input', requestUpdate);
    energySlider.addEventListener('input', requestUpdate);
    valenceSlider.addEventListener('input', requestUpdate);
    window.addEventListener('resize', resizeCanvas);

    resizeCanvas();
    updateSelection();
}
