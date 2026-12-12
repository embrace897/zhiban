const assert = require("node:assert/strict");
const demo = require("../miniprogram/utils/demo");
const { campusTimestamp } = require("../miniprogram/utils/dates");
for (const now of [Date.parse("2026-12-31T23:59:00+08:00"), Date.parse("2028-02-25T08:00:00+08:00")]) {
  const source = demo.notice(now);
  const due = source.match(/截止时间：(.*)/)[1];
  assert.ok(campusTimestamp(due) > now+9*86400000);
  assert.ok(source.includes("虚构体验"));
  const next = demo.change({ deadline: due, materials: ["报名表", "作品说明"] });
  assert.equal(campusTimestamp(due)-campusTimestamp(next.deadline), 86400000);
  assert.equal(next.materialsText, "报名表、作品说明、诚信承诺书");
  assert.equal(demo.change({ deadline: due, materials: ["报名表", "诚信承诺书"] }).materialsText, "报名表、诚信承诺书");
}
console.log("PASS: rolling campus dates across year/leap boundaries, full original material retention and nonduplicated new material");
