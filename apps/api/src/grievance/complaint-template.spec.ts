import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { firstTemplateProblem, parseComplaintTemplate } from "./complaint-template";

describe("complaint template parser", () => {
  it("parses a complete English template", () => {
    const parsed = parseComplaintTemplate(`
Category: Sanitation
District: Khordha
Block: Bhubaneswar Block
Gram Panchayat: Haripur
Village: Haripur
Description: The village drain has been blocked for four days near the school.
`);
    assert.equal(parsed.category, "sanitation");
    assert.equal(parsed.districtId, "dist-khordha");
    assert.equal(parsed.blockId, "block-bbsr");
    assert.equal(parsed.gpId, "gp-haripur");
    assert.equal(parsed.villageId, "vil-haripur");
    assert.equal(firstTemplateProblem(parsed), null);
  });

  it("asks only for a missing description", () => {
    const parsed = parseComplaintTemplate(`
Category: Drinking water
District: Khordha
Block: Bhubaneswar
Gram Panchayat: Haripur GP
Village: Haripur
Description:
`);
    assert.equal(firstTemplateProblem(parsed), "description");
    assert.equal(parsed.category, "drinking_water");
    assert.equal(parsed.villageId, "vil-haripur");
  });

  it("rejects an unknown location without guessing", () => {
    const parsed = parseComplaintTemplate(`
Category: Other
District: Cuttack
Block: Bhubaneswar Block
Gram Panchayat: Haripur
Village: Haripur
Description: Community well needs repair after the recent storm damage.
`);
    assert.equal(firstTemplateProblem(parsed), "district");
    assert.deepEqual(parsed.invalid, ["district"]);
  });
});
