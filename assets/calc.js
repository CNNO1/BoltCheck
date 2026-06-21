export const GRADE_DATA = {
  "8.8": { rm: 800, rp: 640, sp: 580 },
  "10.9": { rm: 1040, rp: 940, sp: 830 },
  "12.9": { rm: 1220, rp: 1100, sp: 970 },
};

export const KATO_TABLE = {
  shearKsi: [10, 15, 20, 25, 30, 40, 50],
  utsKsi: [54, 75, 96, 108, 125, 132, 160, 180, 220],
  values: [
    [2, 2.5, 3, null, null, null, null, null, null],
    [1.5, 1.5, 2, 2.5, 2.5, 3, 3, null, null],
    [1, 1.5, 1.5, 2, 2, 2, 2.5, 3, 3],
    [1, 1, 1.5, 1.5, 1.5, 2, 2, 2.5, 2.5],
    [1, 1, 1, 1.5, 1.5, 1.5, 2, 2, 2.5],
    [1, 1, 1, 1, 1, 1.5, 1.5, 1.5, 2],
    [1, 1, 1, 1, 1, 1, 1, 1.5, 1.5],
  ],
};

export const DEFAULT_INPUTS = {
  threadMode: "insert",
  d: 12,
  p: 1.25,
  grade: "8.8",
  elasticModulus: 209000,
  shankLength: 0,
  threadLength: 35,
  shankDiameter: 12,
  memberStiffness: 7006379.936,
  loadIntroductionFactor: 1,
  torque: 85,
  threadFrictionMin: 0.11,
  threadFrictionMax: 0.19,
  bearingFrictionMin: 0.11,
  bearingFrictionMax: 0.19,
  axialLoadMin: 28412.5,
  axialLoadMax: 28412.5,
  transverseLoad: 0,
  frictionCoefficient: 0.15,
  embedmentLoss: 0,
  requiredClamp: 0,
  fatigueAllowableAmplitude: 0,
  engagementRatio: 2,
  materialShearStrength: 158.6,
  materialShearSafety: 1.5,
  materialTensileStrength: 275,
  materialYieldStrength: 220,
  bearingOuterDiameter: 24,
  bearingInnerDiameter: 13,
  allowableBearingStress: 88,
  boltExpansion: 0.000012,
  memberExpansion: 0.000023,
  temperatureChange: 30,
  thermalGripLength: 35,
  recommendedPreloadRatio: 0.7,
  assemblyUtilizationLimit: 0.9,
  serviceUtilizationLimit: 1,
};

const PI = Math.PI;
const COS_30 = Math.cos(PI / 6);
const EPS = 1e-12;

function finite(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function positive(value) {
  return Math.max(0, finite(value));
}

function divide(numerator, denominator) {
  return Math.abs(denominator) > EPS ? numerator / denominator : Number.NaN;
}

function clamp(value, minimum, maximum) {
  return Math.min(maximum, Math.max(minimum, value));
}

function status(pass, passLabel = "通过", failLabel = "需处理") {
  return { pass: Boolean(pass), label: pass ? passLabel : failLabel };
}

export function normalizeInputs(raw = {}) {
  const migrated = { ...raw };
  if (migrated.axialLoadMax === undefined && migrated.axialLoad !== undefined) {
    migrated.axialLoadMax = migrated.axialLoad;
    migrated.axialLoadMin = migrated.axialLoad;
  }

  const merged = { ...DEFAULT_INPUTS, ...migrated };
  const normalized = {};
  for (const [key, value] of Object.entries(merged)) {
    normalized[key] =
      key === "grade" || key === "threadMode"
        ? String(value)
        : finite(value, DEFAULT_INPUTS[key] ?? 0);
  }
  if (!GRADE_DATA[normalized.grade]) normalized.grade = "8.8";
  if (!["insert", "direct"].includes(normalized.threadMode)) normalized.threadMode = "insert";
  return normalized;
}

export function getKatoRecommendation(materialShearStrengthMpa, boltUtsMpa) {
  const shearKsi = positive(materialShearStrengthMpa) * 0.145038;
  const utsKsi = positive(boltUtsMpa) * 0.145038;

  let row = -1;
  for (let index = 0; index < KATO_TABLE.shearKsi.length; index += 1) {
    if (KATO_TABLE.shearKsi[index] <= shearKsi) row = index;
  }

  const col = KATO_TABLE.utsKsi.findIndex((value) => value >= utsKsi);
  if (row < 0 || col < 0) return null;
  return KATO_TABLE.values[row][col] ?? null;
}

function effectiveBearingDiameter(outerDiameter, innerDiameter) {
  const outer = positive(outerDiameter);
  const inner = positive(innerDiameter);
  const denominator = outer ** 2 - inner ** 2;
  return denominator > EPS
    ? (2 / 3) * divide(outer ** 3 - inner ** 3, denominator)
    : Number.NaN;
}

function tighteningLever(pitch, pitchDiameter, bearingDiameter, threadFriction, bearingFriction) {
  return (
    pitch / (2 * PI) +
    (threadFriction * pitchDiameter) / (2 * COS_30) +
    (bearingFriction * bearingDiameter) / 2
  );
}

function preloadFromTorque(torqueNm, leverMm) {
  return divide(1000 * torqueNm, leverMm);
}

function torqueFromPreload(preloadN, leverMm) {
  return (preloadN * leverMm) / 1000;
}

export function calculateCore(rawInputs) {
  const inputs = normalizeInputs(rawInputs);
  const grade = GRADE_DATA[inputs.grade];
  const d = positive(inputs.d);
  const p = positive(inputs.p);
  const eb = positive(inputs.elasticModulus);
  const d0 = positive(inputs.shankDiameter);
  const cm = positive(inputs.memberStiffness);

  const stressArea = (PI / 4) * (d - 0.9382 * p) ** 2;
  const shankArea = (PI / 4) * d0 ** 2;
  const pitchDiameter = d - 0.64952 * p;
  const minorDiameter = d - 1.22687 * p;
  const polarSectionModulus = (PI * minorDiameter ** 3) / 16;
  const bearingDiameter = effectiveBearingDiameter(
    inputs.bearingOuterDiameter,
    inputs.bearingInnerDiameter,
  );

  const proofLoad = grade.sp * stressArea;
  const yieldLoad = grade.rp * stressArea;
  const ultimateLoad = grade.rm * stressArea;
  const recommendedPreload = inputs.recommendedPreloadRatio * proofLoad;

  const minimumFrictionLever = tighteningLever(
    p,
    pitchDiameter,
    bearingDiameter,
    inputs.threadFrictionMin,
    inputs.bearingFrictionMin,
  );
  const maximumFrictionLever = tighteningLever(
    p,
    pitchDiameter,
    bearingDiameter,
    inputs.threadFrictionMax,
    inputs.bearingFrictionMax,
  );
  const meanFrictionLever = tighteningLever(
    p,
    pitchDiameter,
    bearingDiameter,
    (inputs.threadFrictionMin + inputs.threadFrictionMax) / 2,
    (inputs.bearingFrictionMin + inputs.bearingFrictionMax) / 2,
  );

  const minimumAssemblyPreload = preloadFromTorque(inputs.torque, maximumFrictionLever);
  const maximumAssemblyPreload = preloadFromTorque(inputs.torque, minimumFrictionLever);
  const nominalPreload = preloadFromTorque(inputs.torque, meanFrictionLever);
  const tighteningFactor = divide(maximumAssemblyPreload, minimumAssemblyPreload);

  const maximumThreadTorque =
    maximumAssemblyPreload *
    (p / (2 * PI) + (inputs.threadFrictionMin * pitchDiameter) / (2 * COS_30));
  const assemblyAxialStress = divide(maximumAssemblyPreload, stressArea);
  const assemblyTorsionalStress = divide(maximumThreadTorque, polarSectionModulus);
  const assemblyEquivalentStress = Math.sqrt(
    assemblyAxialStress ** 2 + 3 * assemblyTorsionalStress ** 2,
  );
  const assemblyUtilization = divide(assemblyEquivalentStress, grade.rp);
  const assemblyLimitRatio = divide(
    assemblyUtilization,
    inputs.assemblyUtilizationLimit,
  );

  const shankCompliance =
    inputs.shankLength > 0 ? divide(inputs.shankLength, eb * shankArea) : 0;
  const threadCompliance =
    inputs.threadLength > 0 ? divide(inputs.threadLength, eb * stressArea) : 0;
  const boltCompliance = shankCompliance + threadCompliance;
  const boltStiffness = boltCompliance > EPS ? 1 / boltCompliance : Number.NaN;
  const stiffnessSum = boltStiffness + cm;
  const basicLoadFactor = divide(boltStiffness, stiffnessSum);
  const effectiveLoadFactor = clamp(
    inputs.loadIntroductionFactor * basicLoadFactor,
    0,
    1,
  );
  const equivalentStiffness = divide(boltStiffness * cm, stiffnessSum);
  const thermalGripLength =
    inputs.thermalGripLength > 0
      ? inputs.thermalGripLength
      : inputs.shankLength + inputs.threadLength;
  const thermalPreloadChange =
    equivalentStiffness *
    (inputs.memberExpansion - inputs.boltExpansion) *
    inputs.temperatureChange *
    thermalGripLength;

  const axialLoadMinimum = Math.min(inputs.axialLoadMin, inputs.axialLoadMax);
  const axialLoadMaximum = Math.max(inputs.axialLoadMin, inputs.axialLoadMax);
  const settledMinimumPreload = minimumAssemblyPreload - inputs.embedmentLoss;
  const settledMaximumPreload = maximumAssemblyPreload - inputs.embedmentLoss;
  const serviceMinimumBoltLoad =
    settledMinimumPreload + effectiveLoadFactor * axialLoadMinimum + thermalPreloadChange;
  const serviceMaximumBoltLoad =
    settledMaximumPreload + effectiveLoadFactor * axialLoadMaximum + thermalPreloadChange;
  const serviceAxialStress = divide(serviceMaximumBoltLoad, stressArea);
  const serviceUtilization = divide(serviceMaximumBoltLoad, proofLoad);
  const serviceLimitRatio = divide(
    serviceUtilization,
    inputs.serviceUtilizationLimit,
  );
  const additionalBoltLoadMaximum = effectiveLoadFactor * axialLoadMaximum;
  const additionalBoltLoadLimit =
    (1 - inputs.assemblyUtilizationLimit) * yieldLoad;
  const additionalBoltLoadUtilization = divide(
    additionalBoltLoadMaximum,
    additionalBoltLoadLimit,
  );
  const governingBoltUtilization = Math.max(
    assemblyLimitRatio,
    serviceLimitRatio,
    additionalBoltLoadUtilization,
  );

  const minimumResidualClamp =
    settledMinimumPreload -
    (1 - effectiveLoadFactor) * axialLoadMaximum +
    thermalPreloadChange;
  const slipRequiredClamp =
    inputs.transverseLoad > 0
      ? divide(inputs.transverseLoad, inputs.frictionCoefficient)
      : 0;
  const requiredInterfaceClamp = Math.max(inputs.requiredClamp, slipRequiredClamp);
  const requiredMinimumAssemblyPreload =
    inputs.embedmentLoss +
    (1 - effectiveLoadFactor) * axialLoadMaximum -
    thermalPreloadChange +
    requiredInterfaceClamp;
  const preloadReserve = minimumAssemblyPreload - requiredMinimumAssemblyPreload;
  const separationMargin = minimumResidualClamp - inputs.requiredClamp;
  const frictionCapacity = Math.max(0, inputs.frictionCoefficient * minimumResidualClamp);
  const slipUtilization =
    inputs.transverseLoad === 0 ? 0 : divide(inputs.transverseLoad, frictionCapacity);

  const axialLoadAmplitude = Math.abs(axialLoadMaximum - axialLoadMinimum) / 2;
  const additionalBoltLoadAmplitude = effectiveLoadFactor * axialLoadAmplitude;
  const boltStressAmplitude = divide(additionalBoltLoadAmplitude, stressArea);
  const fatigueUtilization =
    axialLoadAmplitude <= EPS
      ? 0
      : inputs.fatigueAllowableAmplitude > 0
        ? divide(boltStressAmplitude, inputs.fatigueAllowableAmplitude)
        : Number.NaN;

  const insertTapDiameter = d + 1.25 * p;
  const shearDiameter = inputs.threadMode === "insert" ? insertTapDiameter : pitchDiameter;
  const shearAreaPerLength = 0.5 * PI * shearDiameter;
  const engagementLength = inputs.engagementRatio * d;
  const materialUltimatePullout =
    shearAreaPerLength * engagementLength * inputs.materialShearStrength;
  const allowableShearStress = divide(
    inputs.materialShearStrength,
    inputs.materialShearSafety,
  );
  const allowablePulloutLoad =
    shearAreaPerLength * engagementLength * allowableShearStress;
  const designThreadLoad = Math.max(maximumAssemblyPreload, serviceMaximumBoltLoad);
  const pulloutUtilization = divide(designThreadLoad, allowablePulloutLoad);
  const requiredEngagementForWork = divide(
    designThreadLoad,
    shearAreaPerLength * allowableShearStress,
  );
  const requiredEngagementForBoltFirst = divide(
    ultimateLoad,
    shearAreaPerLength * inputs.materialShearStrength,
  );
  const katoRecommendation = getKatoRecommendation(
    inputs.materialShearStrength,
    grade.rm,
  );

  const bearingArea =
    (PI / 4) * (inputs.bearingOuterDiameter ** 2 - inputs.bearingInnerDiameter ** 2);
  const designBearingLoad = Math.max(maximumAssemblyPreload, serviceMaximumBoltLoad);
  const maximumBearingStress =
    bearingArea > EPS ? designBearingLoad / bearingArea : Number.NaN;
  const bearingUtilization = divide(
    maximumBearingStress,
    inputs.allowableBearingStress,
  );
  const requiredBearingOuterDiameter =
    inputs.allowableBearingStress > EPS
      ? Math.sqrt(
          inputs.bearingInnerDiameter ** 2 +
            (4 * designBearingLoad) / (PI * inputs.allowableBearingStress),
        )
      : Number.NaN;

  const fatigueCheck =
    axialLoadAmplitude <= EPS
      ? status(true, "未定义循环载荷幅")
      : inputs.fatigueAllowableAmplitude <= 0
        ? status(false, "", "需输入疲劳许用应力幅")
        : status(
            fatigueUtilization <= 1,
            "动态应力幅通过",
            "动态应力幅超限",
          );

  const checks = {
    assembly: status(
      assemblyUtilization <= inputs.assemblyUtilizationLimit,
      "装配等效应力通过",
      "装配等效应力超限",
    ),
    bolt: status(
      serviceUtilization <= inputs.serviceUtilizationLimit,
      "工作螺栓力通过",
      "工作螺栓力超限",
    ),
    additionalLoad: status(
      additionalBoltLoadUtilization <= 1,
      "附加螺栓力通过",
      "附加螺栓力超限",
    ),
    fatigue: fatigueCheck,
    pullout: status(
      pulloutUtilization <= 1,
      "螺套 / 母材拉脱通过",
      "螺套 / 母材拉脱风险",
    ),
    bearing: status(
      bearingUtilization <= 1,
      "支承面承压通过",
      "支承面压溃风险",
    ),
    clamp: status(
      minimumResidualClamp >= inputs.requiredClamp,
      "残余夹紧力通过",
      "残余夹紧力不足",
    ),
    slip: status(
      inputs.transverseLoad === 0 || slipUtilization <= 1,
      "横向防滑通过",
      "横向滑移风险",
    ),
    kato:
      inputs.threadMode === "direct"
        ? status(true, "直接攻牙不适用 KATO 螺套表")
        : status(
            katoRecommendation !== null && inputs.engagementRatio >= katoRecommendation,
            "达到 KATO 推荐长度",
            katoRecommendation === null ? "超出 KATO 表范围" : "低于 KATO 推荐长度",
          ),
  };

  const invalidReasons = [];
  if (d <= 0) invalidReasons.push("公称直径必须大于 0");
  if (p <= 0 || stressArea <= 0 || minorDiameter <= 0) {
    invalidReasons.push("螺距与直径组合无效");
  }
  if (eb <= 0 || cm <= 0) invalidReasons.push("螺栓与被连接件刚度必须大于 0");
  if (inputs.threadLength + inputs.shankLength <= 0) invalidReasons.push("受拉长度必须大于 0");
  if (inputs.threadFrictionMin < 0 || inputs.bearingFrictionMin < 0) {
    invalidReasons.push("摩擦系数不能为负数");
  }
  if (
    inputs.threadFrictionMin > inputs.threadFrictionMax ||
    inputs.bearingFrictionMin > inputs.bearingFrictionMax
  ) {
    invalidReasons.push("摩擦系数下限不能大于上限");
  }
  if (inputs.loadIntroductionFactor < 0 || inputs.loadIntroductionFactor > 1) {
    invalidReasons.push("载荷引入系数应在 0 到 1 之间");
  }
  if (inputs.frictionCoefficient <= 0 && inputs.transverseLoad > 0) {
    invalidReasons.push("存在横向载荷时摩擦系数必须大于 0");
  }
  if (inputs.materialShearSafety <= 0) invalidReasons.push("母材剪切安全系数必须大于 0");
  if (bearingArea <= 0) invalidReasons.push("支承外径必须大于支承内径");
  if (inputs.allowableBearingStress <= 0) invalidReasons.push("许用压应力必须大于 0");
  if (inputs.assemblyUtilizationLimit <= 0 || inputs.assemblyUtilizationLimit > 1) {
    invalidReasons.push("装配等效应力限值应在 0 到 1 之间");
  }
  if (inputs.serviceUtilizationLimit <= 0) {
    invalidReasons.push("工作螺栓力限值必须大于 0");
  }

  const failedChecks = Object.values(checks).filter((item) => !item.pass);
  const overall = invalidReasons.length
    ? { level: "invalid", label: "输入需要修正" }
    : failedChecks.length
      ? { level: "risk", label: `${failedChecks.length} 项需处理` }
      : { level: "pass", label: "全部校核通过" };

  return {
    inputs,
    grade,
    stressArea,
    shankArea,
    pitchDiameter,
    minorDiameter,
    polarSectionModulus,
    bearingDiameter,
    proofLoad,
    yieldLoad,
    ultimateLoad,
    recommendedPreload,
    minimumFrictionLever,
    maximumFrictionLever,
    meanFrictionLever,
    nominalPreload,
    minimumAssemblyPreload,
    maximumAssemblyPreload,
    tighteningFactor,
    maximumThreadTorque,
    assemblyAxialStress,
    assemblyTorsionalStress,
    assemblyEquivalentStress,
    assemblyUtilization,
    assemblyLimitRatio,
    boltStiffness,
    basicLoadFactor,
    effectiveLoadFactor,
    equivalentStiffness,
    thermalGripLength,
    thermalPreloadChange,
    axialLoadMinimum,
    axialLoadMaximum,
    settledMinimumPreload,
    settledMaximumPreload,
    serviceMinimumBoltLoad,
    serviceMaximumBoltLoad,
    serviceAxialStress,
    serviceUtilization,
    serviceLimitRatio,
    additionalBoltLoadMaximum,
    additionalBoltLoadLimit,
    additionalBoltLoadUtilization,
    governingBoltUtilization,
    minimumResidualClamp,
    slipRequiredClamp,
    requiredInterfaceClamp,
    requiredMinimumAssemblyPreload,
    preloadReserve,
    separationMargin,
    frictionCapacity,
    slipUtilization,
    axialLoadAmplitude,
    additionalBoltLoadAmplitude,
    boltStressAmplitude,
    fatigueUtilization,
    insertTapDiameter,
    shearDiameter,
    shearAreaPerLength,
    engagementLength,
    materialUltimatePullout,
    allowableShearStress,
    allowablePulloutLoad,
    designThreadLoad,
    pulloutUtilization,
    requiredEngagementForWork,
    requiredEngagementForBoltFirst,
    katoRecommendation,
    bearingArea,
    designBearingLoad,
    maximumBearingStress,
    bearingUtilization,
    requiredBearingOuterDiameter,
    checks,
    invalidReasons,
    overall,
  };
}

export function gradeComparison(rawInputs) {
  const inputs = normalizeInputs(rawInputs);
  return Object.entries(GRADE_DATA).map(([gradeName, grade]) => {
    const stressArea = (PI / 4) * (inputs.d - 0.9382 * inputs.p) ** 2;
    const targetPreload = inputs.recommendedPreloadRatio * grade.sp * stressArea;
    const gradeResult = calculateCore({ ...inputs, grade: gradeName });
    const recommendedTorque = torqueFromPreload(targetPreload, gradeResult.meanFrictionLever);
    return {
      grade: gradeName,
      targetPreload,
      recommendedTorque,
      pulloutShare: divide(targetPreload, gradeResult.allowablePulloutLoad),
      proofLoad: gradeResult.proofLoad,
      currentBoltUtilization: gradeResult.governingBoltUtilization,
      assemblyUtilization: gradeResult.assemblyUtilization,
    };
  });
}

function isFeasible(result) {
  return (
    result.invalidReasons.length === 0 &&
    result.checks.assembly.pass &&
    result.checks.bolt.pass &&
    result.checks.additionalLoad.pass &&
    result.checks.fatigue.pass &&
    result.checks.pullout.pass &&
    result.checks.bearing.pass &&
    result.checks.clamp.pass &&
    result.checks.slip.pass
  );
}

export function torqueSweep(rawInputs, options = {}) {
  const inputs = normalizeInputs(rawInputs);
  const comparison = gradeComparison(inputs);
  const suggestedMax = Math.max(...comparison.map((item) => item.recommendedTorque));
  const maxTorque =
    options.maxTorque ?? Math.max(160, inputs.torque * 1.8, suggestedMax * 1.2);
  const count = Math.max(100, options.count ?? 200);
  const points = [];

  for (let index = 0; index <= count; index += 1) {
    const torque = (maxTorque * index) / count;
    const result = calculateCore({ ...inputs, torque });
    points.push({
      torque,
      bolt: result.governingBoltUtilization,
      pullout: result.pulloutUtilization,
      bearing: result.bearingUtilization,
      clampMargin: result.preloadReserve,
      slip: result.slipUtilization,
      feasible: isFeasible(result),
    });
  }

  const feasiblePoints = points.filter((point) => point.feasible);
  let window = null;
  if (feasiblePoints.length) {
    window = {
      min: feasiblePoints[0].torque,
      max: feasiblePoints[feasiblePoints.length - 1].torque,
    };
  }
  return { maxTorque, points, window };
}

export function calculateBolt(rawInputs) {
  const core = calculateCore(rawInputs);
  return {
    ...core,
    gradeComparison: gradeComparison(core.inputs),
    sweep: torqueSweep(core.inputs),
  };
}

export function buildRecommendations(result) {
  const recommendations = [];
  if (!result.checks.assembly.pass) {
    recommendations.push(
      "装配等效应力超限：降低扭矩或缩小摩擦散差；装配阶段应同时考虑轴向拉应力与螺纹扭转应力。",
    );
  }
  if (!result.checks.bolt.pass) {
    recommendations.push(
      "工作螺栓力超限：降低最大轴向载荷或装配预紧，必要时增大规格；提高等级前须同步复核母材与支承面。",
    );
  }
  if (!result.checks.additionalLoad.pass) {
    recommendations.push(
      "轴向工作载荷分配到螺栓的附加力超过装配屈服裕量：降低有效载荷因子或最大轴向载荷，并复核载荷引入位置。",
    );
  }
  if (!result.checks.fatigue.pass) {
    recommendations.push(
      Number.isFinite(result.fatigueUtilization)
        ? "动态应力幅超限：降低载荷幅、减小有效载荷因子或提高连接柔度，并按螺纹制造状态确定许用应力幅。"
        : "已输入循环轴向载荷，但未提供疲劳许用应力幅；该参数应由适用规范、螺纹制造状态或试验数据确定。",
    );
  }
  if (!result.checks.bearing.pass) {
    recommendations.push(
      `支承面承压超限：在其他参数不变时，支承外径至少约 ${roundUp(result.requiredBearingOuterDiameter, 0.5).toFixed(1)} mm，或降低控制载荷。`,
    );
  }
  if (!result.checks.pullout.pass) {
    recommendations.push(
      `母材拉脱风险：有效啮合长度至少约 ${roundUp(result.requiredEngagementForWork, 0.5).toFixed(1)} mm（${roundUp(result.requiredEngagementForWork / result.inputs.d, 0.1).toFixed(1)}D）。`,
    );
  }
  if (!result.checks.clamp.pass) {
    recommendations.push(
      "残余夹紧力不足：按最小装配预紧、沉降损失、最大轴向载荷和温差组合复核，不应仅用名义预紧力判断。",
    );
  }
  if (!result.checks.slip.pass) {
    recommendations.push(
      "横向防滑不足：采用可靠的滑动摩擦系数，增加最小夹紧力，或设置止口/定位销承担横向载荷。",
    );
  }
  if (result.inputs.threadMode === "insert" && !result.checks.kato.pass) {
    recommendations.push(
      result.katoRecommendation === null
        ? "当前材料与螺栓组合超出内置螺套推荐表范围，应查供应商数据或进行拉脱试验。"
        : `钢丝螺套推荐有效啮合长度不低于 ${result.katoRecommendation.toFixed(1)}D。`,
    );
  }
  if (!result.sweep.window) {
    recommendations.push(
      "当前输入下不存在同时满足装配、工作、夹紧、拉脱与承压判据的扭矩窗口，需要调整几何、材料、载荷或装配散差。",
    );
  }
  if (!recommendations.length) {
    recommendations.push(
      "当前输入下各项校核通过；关键连接仍应结合完整 VDI 2230 计算、装配过程能力、供应商数据及试验验证。",
    );
  }
  return recommendations;
}

function roundUp(value, step) {
  if (!Number.isFinite(value)) return value;
  return Math.ceil(value / step) * step;
}
