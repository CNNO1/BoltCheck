import {
  DEFAULT_INPUTS,
  buildRecommendations,
  calculateBolt,
  normalizeInputs,
} from "./calc.js";

const STORAGE_KEY = "boltcheck-data-v2";
const THEME_KEY = "boltcheck-theme";
const inputIds = Object.keys(DEFAULT_INPUTS).filter((key) => key !== "threadMode");

const state = {
  inputs: { ...DEFAULT_INPUTS },
  result: null,
  toastTimer: null,
};

const el = {};

document.addEventListener("DOMContentLoaded", init);

function init() {
  [
    "inputForm",
    "statusBanner",
    "heroStatus",
    "overallStatus",
    "overallSummary",
    "currentTorque",
    "boltUtilization",
    "pulloutUtilization",
    "bearingUtilization",
    "residualClamp",
    "boltMeter",
    "pulloutMeter",
    "bearingMeter",
    "clampMeter",
    "boltMetricNote",
    "pulloutMetricNote",
    "bearingMetricNote",
    "clampMetricNote",
    "torqueChart",
    "torqueWindow",
    "torqueWindowValue",
    "torqueWindowNote",
    "checkList",
    "recommendationList",
    "gradeTableBody",
    "detailTableBody",
    "loadExampleButton",
    "resetButton",
    "themeButton",
    "exportButton",
    "printButton",
    "importInput",
    "diagramDiameter",
    "diagramEngagement",
    "insertDrawing",
    "toast",
  ].forEach((id) => {
    el[id] = document.getElementById(id);
  });

  inputIds.forEach((id) => {
    if (!el[id]) el[id] = document.getElementById(id);
  });

  restoreTheme();
  bindEvents();
  setInputs(loadSavedData() || DEFAULT_INPUTS, false);
  recalculate();
}

function bindEvents() {
  document.querySelectorAll("[data-input]").forEach((input) => {
    input.addEventListener("input", scheduleRecalculate);
    input.addEventListener("change", scheduleRecalculate);
  });

  document.querySelectorAll("[data-thread-mode]").forEach((button) => {
    button.addEventListener("click", () => {
      state.inputs.threadMode = button.dataset.threadMode;
      syncThreadMode();
      recalculate();
    });
  });

  el.loadExampleButton.addEventListener("click", () => {
    setInputs(DEFAULT_INPUTS);
    toast("已载入示例参数。");
  });
  el.resetButton.addEventListener("click", () => {
    setInputs(DEFAULT_INPUTS);
    toast("已恢复默认参数。");
  });
  el.themeButton.addEventListener("click", toggleTheme);
  el.exportButton.addEventListener("click", exportData);
  el.printButton.addEventListener("click", () => window.print());
  el.importInput.addEventListener("change", importData);
}

let updateTimer = null;
function scheduleRecalculate() {
  clearTimeout(updateTimer);
  updateTimer = setTimeout(recalculate, 60);
}

function collectInputs() {
  const next = { ...state.inputs };
  inputIds.forEach((id) => {
    const input = el[id];
    if (!input) return;
    next[id] = input.tagName === "SELECT" ? input.value : Number(input.value);
  });
  next.threadMode = state.inputs.threadMode;
  return normalizeInputs(next);
}

function setInputs(rawInputs, shouldCalculate = true) {
  state.inputs = normalizeInputs(rawInputs);
  inputIds.forEach((id) => {
    if (el[id] && state.inputs[id] !== undefined) el[id].value = state.inputs[id];
  });
  syncThreadMode();
  if (shouldCalculate) recalculate();
}

function syncThreadMode() {
  document.querySelectorAll("[data-thread-mode]").forEach((button) => {
    button.classList.toggle("active", button.dataset.threadMode === state.inputs.threadMode);
  });
}

function recalculate() {
  state.inputs = collectInputs();
  state.result = calculateBolt(state.inputs);
  saveData();
  render();
}

function render() {
  const result = state.result;
  renderValidation(result);
  renderStatus(result);
  renderMetrics(result);
  renderChecks(result);
  renderRecommendations(result);
  renderGradeTable(result);
  renderDetails(result);
  renderTorqueChart(result);
  renderDiagram(result);
}

function renderValidation(result) {
  document.querySelectorAll(".field-grid label").forEach((label) => {
    label.classList.remove("invalid");
  });
  const invalidIds = [];
  if (result.inputs.d <= 0) invalidIds.push("d");
  if (result.inputs.p <= 0 || result.stressArea <= 0 || result.minorDiameter <= 0) {
    invalidIds.push("p");
  }
  if (result.inputs.elasticModulus <= 0) invalidIds.push("elasticModulus");
  if (result.inputs.memberStiffness <= 0) invalidIds.push("memberStiffness");
  if (result.inputs.shankLength + result.inputs.threadLength <= 0) {
    invalidIds.push("shankLength", "threadLength");
  }
  if (
    result.inputs.threadFrictionMin > result.inputs.threadFrictionMax ||
    result.inputs.threadFrictionMin < 0
  ) {
    invalidIds.push("threadFrictionMin", "threadFrictionMax");
  }
  if (
    result.inputs.bearingFrictionMin > result.inputs.bearingFrictionMax ||
    result.inputs.bearingFrictionMin < 0
  ) {
    invalidIds.push("bearingFrictionMin", "bearingFrictionMax");
  }
  if (result.inputs.loadIntroductionFactor < 0 || result.inputs.loadIntroductionFactor > 1) {
    invalidIds.push("loadIntroductionFactor");
  }
  if (result.inputs.frictionCoefficient <= 0 && result.inputs.transverseLoad > 0) {
    invalidIds.push("frictionCoefficient");
  }
  if (result.inputs.materialShearSafety <= 0) invalidIds.push("materialShearSafety");
  if (result.inputs.bearingOuterDiameter <= result.inputs.bearingInnerDiameter) {
    invalidIds.push("bearingOuterDiameter", "bearingInnerDiameter");
  }
  if (result.inputs.allowableBearingStress <= 0) invalidIds.push("allowableBearingStress");
  if (
    result.inputs.assemblyUtilizationLimit <= 0 ||
    result.inputs.assemblyUtilizationLimit > 1
  ) {
    invalidIds.push("assemblyUtilizationLimit");
  }
  if (result.inputs.serviceUtilizationLimit <= 0) invalidIds.push("serviceUtilizationLimit");
  invalidIds.forEach((id) => el[id]?.closest("label")?.classList.add("invalid"));
}

function renderStatus(result) {
  const level = result.overall.level;
  el.statusBanner.className = `status-banner panel ${level === "pass" ? "" : level}`.trim();
  el.overallStatus.textContent = result.overall.label;
  el.heroStatus.textContent = result.overall.label;
  el.heroStatus.classList.toggle("risk", level !== "pass");
  el.currentTorque.textContent = formatNumber(result.inputs.torque, 1);

  if (result.invalidReasons.length) {
    el.overallSummary.textContent = result.invalidReasons.join("；");
    return;
  }

  const failed = Object.values(result.checks)
    .filter((item) => !item.pass)
    .map((item) => item.label);
  el.overallSummary.textContent = failed.length
    ? failed.join("；")
    : "当前输入下各项判据满足。";
}

function renderMetrics(result) {
  setMetric(
    "bolt",
    result.governingBoltUtilization,
    `装配 ${formatNumber(result.assemblyLimitRatio * 100, 1)}% · 工作 ${formatNumber(result.serviceLimitRatio * 100, 1)}% · 附加 ${formatNumber(result.additionalBoltLoadUtilization * 100, 1)}%`,
    result.checks.assembly.pass &&
      result.checks.bolt.pass &&
      result.checks.additionalLoad.pass,
  );
  setMetric(
    "pullout",
    result.pulloutUtilization,
    `${formatForce(result.designThreadLoad)} / ${formatForce(result.allowablePulloutLoad)}`,
    result.checks.pullout.pass,
  );
  setMetric(
    "bearing",
    result.bearingUtilization,
    `${formatNumber(result.maximumBearingStress, 1)} / ${formatNumber(result.inputs.allowableBearingStress, 1)} MPa`,
    result.checks.bearing.pass,
  );

  const clampPass = result.checks.clamp.pass && result.checks.slip.pass;
  const clampCard = document.querySelector('[data-metric="clamp"]');
  clampCard.classList.toggle("risk", !clampPass);
  el.residualClamp.textContent = formatNumber(result.minimumResidualClamp, 0);
  el.clampMeter.style.width = `${clampMeterWidth(result)}%`;
  el.clampMetricNote.textContent =
    `最低要求 ${formatForce(result.requiredInterfaceClamp)} · 预紧裕度 ${formatForce(result.preloadReserve)}`;
}

function setMetric(name, utilization, note, pass) {
  const card = document.querySelector(`[data-metric="${name}"]`);
  card.classList.toggle("risk", !pass);
  el[`${name}Utilization`].textContent = formatNumber(utilization * 100, 1);
  el[`${name}Meter`].style.width =
    `${Math.min(Math.max((Number.isFinite(utilization) ? utilization : 0) * 100, 0), 100)}%`;
  el[`${name}MetricNote`].textContent = note;
}

function clampMeterWidth(result) {
  const basis = Math.max(
    Math.abs(result.minimumAssemblyPreload),
    Math.abs(result.requiredInterfaceClamp),
    1,
  );
  return Math.min(100, Math.max(0, (Math.max(result.minimumResidualClamp, 0) / basis) * 100));
}

function renderChecks(result) {
  const fatigueValue =
    result.axialLoadAmplitude <= 0
      ? "无载荷幅"
      : result.inputs.fatigueAllowableAmplitude <= 0
        ? "待输入"
        : `${formatNumber(result.fatigueUtilization * 100, 1)}%`;
  const checks = [
    [
      "装配等效应力",
      result.checks.assembly,
      `${formatNumber(result.assemblyUtilization * 100, 1)}% Rp`,
    ],
    [
      "工作螺栓力",
      result.checks.bolt,
      `${formatNumber(result.serviceUtilization * 100, 1)}% Fp`,
    ],
    [
      "附加螺栓力",
      result.checks.additionalLoad,
      `${formatNumber(result.additionalBoltLoadUtilization * 100, 1)}%`,
    ],
    ["动态应力幅", result.checks.fatigue, fatigueValue],
    [
      "螺套 / 母材拉脱",
      result.checks.pullout,
      `${formatNumber(result.pulloutUtilization * 100, 1)}%`,
    ],
    [
      "支承面压溃",
      result.checks.bearing,
      `${formatNumber(result.bearingUtilization * 100, 1)}%`,
    ],
    ["残余夹紧 / 分离", result.checks.clamp, formatForce(result.minimumResidualClamp)],
    [
      "横向滑移",
      result.checks.slip,
      result.inputs.transverseLoad === 0
        ? "无横载"
        : `${formatNumber(result.slipUtilization * 100, 1)}%`,
    ],
    [
      "螺套长度建议",
      result.checks.kato,
      result.inputs.threadMode === "direct"
        ? "不适用"
        : result.katoRecommendation === null
          ? "表外"
          : `${formatNumber(result.katoRecommendation, 1)}D`,
    ],
  ];

  el.checkList.innerHTML = checks
    .map(
      ([name, check, value]) => `
        <div class="check-item ${check.pass ? "" : "risk"}">
          <i>${check.pass ? "✓" : "!"}</i>
          <span>${name}<small>${check.label}</small></span>
          <b>${value}</b>
        </div>`,
    )
    .join("");
}

function renderRecommendations(result) {
  el.recommendationList.innerHTML = buildRecommendations(result)
    .map((item) => `<li>${item}</li>`)
    .join("");
}

function renderGradeTable(result) {
  el.gradeTableBody.innerHTML = result.gradeComparison
    .map((item) => {
      const materialPass = item.pulloutShare <= 1;
      const current = item.grade === result.inputs.grade;
      return `
        <tr>
          <td><strong>${item.grade}${current ? " · 当前" : ""}</strong></td>
          <td>${formatForce(item.targetPreload)}</td>
          <td>${formatNumber(item.recommendedTorque, 1)} N·m</td>
          <td>${formatNumber(item.pulloutShare * 100, 1)}%</td>
          <td>${formatNumber(item.currentBoltUtilization * 100, 1)}%</td>
          <td><span class="table-status ${materialPass ? "" : "risk"}">${
            materialPass ? "母材许用内" : "超过母材许用"
          }</span></td>
        </tr>`;
    })
    .join("");
}

function renderDetails(result) {
  const fatigueUtilization =
    result.axialLoadAmplitude <= 0 ? 0 : result.fatigueUtilization;
  const rows = [
    ["螺栓", "螺栓应力面积 As", "π/4 × (d − 0.9382p)²", result.stressArea, "mm²", 2],
    ["螺栓", "螺纹中径 d2", "d − 0.64952p", result.pitchDiameter, "mm", 3],
    ["螺栓", "螺纹小径近似 d3", "d − 1.22687p", result.minorDiameter, "mm", 3],
    ["螺栓", "支承摩擦等效直径 Dkm", "2/3 × (dw³−Dh³)/(dw²−Dh²)", result.bearingDiameter, "mm", 3],
    ["螺栓", "Rm / Rp0.2 / Sp", "ISO 898-1 等级数据", `${result.grade.rm} / ${result.grade.rp} / ${result.grade.sp}`, "MPa", null],
    ["螺栓", "保证载荷 Fp", "Sp × As", result.proofLoad, "N", 1],
    ["螺栓", "屈服载荷 Fy", "Rp0.2 × As", result.yieldLoad, "N", 1],
    ["螺栓", "极限拉断载荷 Fu", "Rm × As", result.ultimateLoad, "N", 1],
    ["装配", "最小装配预紧 FM,min", "T / 最大摩擦力臂", result.minimumAssemblyPreload, "N", 1],
    ["装配", "名义装配预紧 FM,nom", "T / 平均摩擦力臂", result.nominalPreload, "N", 1],
    ["装配", "最大装配预紧 FM,max", "T / 最小摩擦力臂", result.maximumAssemblyPreload, "N", 1],
    ["装配", "拧紧系数 αA", "FM,max / FM,min", result.tighteningFactor, "—", 3],
    ["装配", "最大螺纹扭矩 MG", "FM,max[p/(2π)+μG,min·d2/(2cos30°)]", result.maximumThreadTorque / 1000, "N·m", 2],
    ["装配", "轴向装配应力", "FM,max / As", result.assemblyAxialStress, "MPa", 2],
    ["装配", "扭转剪应力", "MG / Wp(d3)", result.assemblyTorsionalStress, "MPa", 2],
    ["装配", "装配等效应力", "√(σ²+3τ²)", result.assemblyEquivalentStress, "MPa", 2],
    ["装配", "装配利用率", "σred,M / Rp0.2", result.assemblyUtilization, "—", 4],
    ["刚度", "螺栓刚度 Cb", "1 / [Ls/(EbA0) + Lt/(EbAs)]", result.boltStiffness, "N/mm", 0],
    ["刚度", "基础载荷因子 ΦK", "Cb / (Cb + Cm)", result.basicLoadFactor, "—", 4],
    ["刚度", "有效载荷因子 Φn", "n × ΦK，限制在 0…1", result.effectiveLoadFactor, "—", 4],
    ["热", "热预紧变化 ΔFth", "Ceq(αm−αb)ΔT·lth", result.thermalPreloadChange, "N", 1],
    ["工作", "最小工作螺栓力", "FM,min−Fz+ΦnFa,min+ΔFth", result.serviceMinimumBoltLoad, "N", 1],
    ["工作", "最大工作螺栓力", "FM,max−Fz+ΦnFa,max+ΔFth", result.serviceMaximumBoltLoad, "N", 1],
    ["工作", "工作螺栓力利用率", "FS,max / Fp", result.serviceUtilization, "—", 4],
    ["工作", "最大附加螺栓力 FSA", "Φn × Fa,max", result.additionalBoltLoadMaximum, "N", 1],
    ["工作", "附加螺栓力利用率", "FSA / [(1−νM)Rp0.2As]", result.additionalBoltLoadUtilization, "—", 4],
    ["夹紧", "所需最小装配预紧", "Fz+(1−Φn)Fa,max−ΔFth+FK,req", result.requiredMinimumAssemblyPreload, "N", 1],
    ["夹紧", "最小预紧裕度", "FM,min − FM,min,req", result.preloadReserve, "N", 1],
    ["夹紧", "最小残余夹紧力", "FM,min−Fz−(1−Φn)Fa,max+ΔFth", result.minimumResidualClamp, "N", 1],
    ["夹紧", "分离安全裕度", "FK,min − FKerf", result.separationMargin, "N", 1],
    ["横向", "摩擦防滑能力", "μT × max(FK,min,0)", result.frictionCapacity, "N", 1],
    ["横向", "横向滑移利用率", "Fq / (μT·FK,min)", result.slipUtilization, "—", 4],
    ["疲劳", "外载幅 Fa,a", "(Fa,max−Fa,min)/2", result.axialLoadAmplitude, "N", 1],
    ["疲劳", "螺栓应力幅 σa", "Φn·Fa,a / As", result.boltStressAmplitude, "MPa", 3],
    ["疲劳", "应力幅利用率", "σa / σA,allow", fatigueUtilization, "—", 4],
    ["螺纹/螺套", "单位啮合长度剪切面积", "0.5π × 剪切直径", result.shearAreaPerLength, "mm²/mm", 3],
    ["螺纹/螺套", "有效啮合长度 Le", "(Le/d) × d", result.engagementLength, "mm", 2],
    ["螺纹/螺套", "母材拉脱许用力", "单位剪切面积 × Le × τallow", result.allowablePulloutLoad, "N", 1],
    ["螺纹/螺套", "拉脱利用率", "控制螺纹载荷 / 拉脱许用力", result.pulloutUtilization, "—", 4],
    ["螺纹/螺套", "按控制载荷所需 Le", "Fthread / (单位剪切面积 × τallow)", result.requiredEngagementForWork, "mm", 3],
    ["螺纹/螺套", "希望螺栓先断所需 Le", "Fu / (单位剪切面积 × τu)", result.requiredEngagementForBoltFirst, "mm", 3],
    ["承压", "支承面积 Ap", "π/4 × (dw² − Dh²)", result.bearingArea, "mm²", 2],
    ["承压", "最大支承压应力", "控制支承载荷 / Ap", result.maximumBearingStress, "MPa", 3],
    ["承压", "承压利用率", "pmax / pallow", result.bearingUtilization, "—", 4],
  ];

  el.detailTableBody.innerHTML = rows
    .map(([module, item, formula, value, unit, digits]) => {
      const renderedValue =
        typeof value === "string" ? value : formatNumber(value, digits ?? 1);
      return `
        <tr>
          <td>${module}</td>
          <td><strong>${item}</strong></td>
          <td>${formula}</td>
          <td>${renderedValue}</td>
          <td>${unit}</td>
        </tr>`;
    })
    .join("");
}

function renderTorqueChart(result) {
  const width = 760;
  const height = 270;
  const margin = { top: 14, right: 18, bottom: 34, left: 45 };
  const plotWidth = width - margin.left - margin.right;
  const plotHeight = height - margin.top - margin.bottom;
  const finiteUtilizations = result.sweep.points
    .flatMap((point) => [point.bolt, point.pullout, point.bearing])
    .filter(Number.isFinite);
  const observedMax = Math.max(1.25, ...finiteUtilizations);
  const yMax = Math.min(4, Math.ceil(observedMax * 4) / 4);
  const x = (torque) => margin.left + (torque / result.sweep.maxTorque) * plotWidth;
  const y = (utilization) =>
    margin.top + plotHeight - (Math.min(Math.max(utilization, 0), yMax) / yMax) * plotHeight;

  const path = (key) =>
    result.sweep.points
      .filter((point) => Number.isFinite(point[key]))
      .map(
        (point, index) =>
          `${index ? "L" : "M"}${x(point.torque).toFixed(2)},${y(point[key]).toFixed(2)}`,
      )
      .join(" ");

  const yTicks = [];
  const step = yMax <= 1.5 ? 0.25 : yMax <= 2.5 ? 0.5 : 1;
  for (let value = 0; value <= yMax + EPSILON; value += step) yTicks.push(value);
  const xTicks = Array.from(
    { length: 6 },
    (_, index) => (result.sweep.maxTorque * index) / 5,
  );
  const feasibleRect = result.sweep.window
    ? `<rect class="chart-feasible" x="${x(result.sweep.window.min)}" y="${margin.top}" width="${Math.max(
        1,
        x(result.sweep.window.max) - x(result.sweep.window.min),
      )}" height="${plotHeight}" />`
    : "";
  const currentX = x(Math.min(Math.max(result.inputs.torque, 0), result.sweep.maxTorque));

  el.torqueChart.innerHTML = `
    <svg viewBox="0 0 ${width} ${height}" role="img" aria-label="扭矩与螺栓、拉脱、承压利用率曲线">
      ${feasibleRect}
      ${yTicks
        .map(
          (tick) => `
            <line class="chart-grid ${Math.abs(tick - 1) < 0.001 ? "limit" : ""}" x1="${margin.left}" x2="${width - margin.right}" y1="${y(tick)}" y2="${y(tick)}" />
            <text class="chart-text" x="${margin.left - 9}" y="${y(tick) + 3}" text-anchor="end">${formatNumber(tick * 100, 0)}%</text>`,
        )
        .join("")}
      ${xTicks
        .map(
          (tick) => `
            <line class="chart-grid" x1="${x(tick)}" x2="${x(tick)}" y1="${margin.top}" y2="${margin.top + plotHeight}" />
            <text class="chart-text" x="${x(tick)}" y="${height - 12}" text-anchor="middle">${formatNumber(tick, 0)}</text>`,
        )
        .join("")}
      <path class="chart-line bolt" d="${path("bolt")}" />
      <path class="chart-line pullout" d="${path("pullout")}" />
      <path class="chart-line bearing" d="${path("bearing")}" />
      <line class="chart-current" x1="${currentX}" x2="${currentX}" y1="${margin.top}" y2="${margin.top + plotHeight}" />
      <text class="chart-text" x="${Math.min(currentX + 5, width - 72)}" y="${margin.top + 10}">当前 ${formatNumber(result.inputs.torque, 1)} N·m</text>
      <text class="chart-text" x="${width - margin.right}" y="${height - 12}" text-anchor="end">扭矩 N·m</text>
    </svg>`;

  const window = result.sweep.window;
  el.torqueWindow.classList.toggle("no-window", !window);
  el.torqueWindowValue.textContent = window
    ? `${formatNumber(window.min, 1)} – ${formatNumber(window.max, 1)} N·m`
    : "无可行窗口";
  el.torqueWindowNote.textContent = window
    ? "绿色区域同时满足装配、工作、夹紧、拉脱、承压及动态判据"
    : "当前输入下不能仅通过调整扭矩同时消除全部风险";
}

const EPSILON = 1e-9;

function renderDiagram(result) {
  el.diagramDiameter.textContent = `d = ${formatNumber(result.inputs.d, 1)} mm`;
  el.diagramEngagement.textContent = `Le = ${formatNumber(result.engagementLength, 1)} mm`;
  const direct = result.inputs.threadMode === "direct";
  el.insertDrawing.style.display = direct ? "none" : "";
  document.querySelector(".insert-label").textContent = direct ? "直接内螺纹" : "钢丝螺套";
}

function exportData() {
  const payload = {
    tool: "BoltCheck",
    version: 2,
    exportedAt: new Date().toISOString(),
    inputs: state.inputs,
    summary: {
      status: state.result.overall.label,
      assemblyUtilization: state.result.assemblyUtilization,
      serviceUtilization: state.result.serviceUtilization,
      fatigueUtilization: state.result.fatigueUtilization,
      pulloutUtilization: state.result.pulloutUtilization,
      bearingUtilization: state.result.bearingUtilization,
      minimumResidualClamp: state.result.minimumResidualClamp,
      torqueWindow: state.result.sweep.window,
    },
  };
  download("boltcheck-data.json", JSON.stringify(payload, null, 2), "application/json");
  toast("输入与计算摘要已导出。");
}

async function importData(event) {
  const [file] = Array.from(event.target.files || []);
  event.target.value = "";
  if (!file) return;
  try {
    const parsed = JSON.parse(await file.text());
    setInputs(parsed.inputs || parsed);
    toast("数据已导入并重新计算。");
  } catch (error) {
    console.error(error);
    toast("数据文件无法解析。");
  }
}

function download(filename, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function saveData() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.inputs));
  } catch {
    // Storage restrictions should not block calculations.
  }
}

function loadSavedData() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function restoreTheme() {
  const saved = localStorage.getItem(THEME_KEY);
  const theme =
    saved || (window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark");
  document.documentElement.dataset.theme = theme;
}

function toggleTheme() {
  const next = document.documentElement.dataset.theme === "light" ? "dark" : "light";
  document.documentElement.dataset.theme = next;
  localStorage.setItem(THEME_KEY, next);
}

function toast(message) {
  clearTimeout(state.toastTimer);
  el.toast.textContent = message;
  el.toast.classList.add("show");
  state.toastTimer = setTimeout(() => el.toast.classList.remove("show"), 2600);
}

function formatNumber(value, digits = 1) {
  if (!Number.isFinite(value)) return "—";
  return new Intl.NumberFormat("zh-CN", {
    minimumFractionDigits: 0,
    maximumFractionDigits: digits,
  }).format(value);
}

function formatForce(value) {
  return `${formatNumber(value, Math.abs(value) < 100 ? 1 : 0)} N`;
}
