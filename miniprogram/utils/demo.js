// 明确标记的虚构样例；日期按校园时间滚动，避免发布会演示样例过期。
const { campusTimestamp } = require("./dates");
function campusDate(timestamp) {
  return new Date(timestamp + 8 * 3600000).toISOString().slice(0, 10);
}
function notice(timestamp = Date.now()) {
  return "校园创新竞赛报名（虚构体验）\n截止时间：" +
    campusDate(timestamp + 10 * 86400000) + " 18:00\n提交平台：学院平台A（演示）\n材料：报名表、作品说明\n本通知为虚构样例，请本人核对要求后确认；不会代为报名。";
}
function change(affair) {
  const deadline = campusDate(campusTimestamp(affair.deadline) - 86400000) + " 18:00";
  const materials = [...new Set([...affair.materials, "诚信承诺书"])];
  const location = "学院平台B（演示）";
  return { deadline, location, materialsText: materials.join("、"),
    source: "竞赛补充通知（虚构体验）\n截止时间：" + deadline + "\n提交平台：" + location +
      "\n材料：" + materials.join("、") + "\n原材料继续保留，新增诚信承诺书；请按新要求核对并调整。" };
}
module.exports = { notice, change };
