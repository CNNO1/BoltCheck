import assert from "node:assert/strict";
import { DEFAULT_INPUTS, calculateBolt } from "../assets/calc.js";

function close(actual, expected, tolerance = 1e-8) {
  assert.ok(
    Math.abs(actual - expected) <= tolerance * Math.max(1, Math.abs(expected)),
    `Expected ${expected}, received ${actual}`,
  );
}

const result = calculateBolt(DEFAULT_INPUTS);

close(result.stressArea, 92.0717103448778);
close(result.proofLoad, 53401.59200002912);
close(result.minimumAssemblyPreload, 26270.901677029156);
close(result.nominalPreload, 32739.655035316842);
close(result.maximumAssemblyPreload, 43434.69428307587);
close(result.tighteningFactor, 1.6533385422798204);
close(result.assemblyEquivalentStress, 561.1756243557778);
close(result.assemblyUtilization, 0.8768369130559028);
close(result.boltStiffness, 549799.6417736989);
close(result.basicLoadFactor, 0.07276159018122332);
close(result.effectiveLoadFactor, 0.07276159018122332);
close(result.thermalPreloadChange, 5888.136241185402);
close(result.serviceMaximumBoltLoad, 51390.169205285274);
close(result.serviceUtilization, 0.9623340293910573);
close(result.additionalBoltLoadMaximum, 2067.3386810240077);
close(result.additionalBoltLoadLimit, 5892.589462072182);
close(result.minimumResidualClamp, 5813.876599238566);
close(result.allowablePulloutLoad, 54060.84054223852);
close(result.pulloutUtilization, 0.9505987825907626);
close(result.bearingArea, 319.6570525027615);
close(result.maximumBearingStress, 160.76657406093463);
close(result.bearingUtilization, 1.8268928870560754);
assert.equal(result.katoRecommendation, 2);
assert.equal(result.checks.assembly.pass, true);
assert.equal(result.checks.bolt.pass, true);
assert.equal(result.checks.additionalLoad.pass, true);
assert.equal(result.checks.fatigue.pass, true);
assert.equal(result.checks.pullout.pass, true);
assert.equal(result.checks.bearing.pass, false);
assert.equal(result.sweep.window, null);

const cyclicWithoutLimit = calculateBolt({
  ...DEFAULT_INPUTS,
  axialLoadMin: 0,
  axialLoadMax: DEFAULT_INPUTS.axialLoadMax,
  fatigueAllowableAmplitude: 0,
});
assert.equal(cyclicWithoutLimit.checks.fatigue.pass, false);
assert.equal(cyclicWithoutLimit.checks.fatigue.label, "需输入疲劳许用应力幅");

const cyclicWithLimit = calculateBolt({
  ...DEFAULT_INPUTS,
  axialLoadMin: 0,
  axialLoadMax: DEFAULT_INPUTS.axialLoadMax,
  fatigueAllowableAmplitude: 50,
});
assert.equal(cyclicWithLimit.checks.fatigue.pass, true);
assert.ok(cyclicWithLimit.fatigueUtilization > 0);

const direct = calculateBolt({ ...DEFAULT_INPUTS, threadMode: "direct" });
assert.equal(direct.checks.kato.pass, true);
assert.ok(direct.allowablePulloutLoad < result.allowablePulloutLoad);

const zeroShank = calculateBolt({
  ...DEFAULT_INPUTS,
  shankLength: 0,
  shankDiameter: 0,
});
assert.ok(Number.isFinite(zeroShank.boltStiffness));

console.log("Calculator regression checks passed.");
