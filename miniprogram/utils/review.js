// 与服务端接受的校园本地日期格式一致，不把无效日期自动滚动到下月。
function validDeadline(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?: (\d{2}):(\d{2}))?$/.exec(value);
  if (!m) return false;
  const year = Number(m[1]), month = Number(m[2]), day = Number(m[3]);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  return year >= 1 && month >= 1 && month <= 12 && day >= 1 &&
    day <= [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1] &&
    (m[4] === undefined || (Number(m[4]) < 24 && Number(m[5]) < 60));
}
function validate(data) {
  if (!data.source.trim()) return "请补全通知原文，再逐项核对。";
  if (data.title !== undefined && !data.title.trim()) return "请补全事务标题。";
  if (!validDeadline(data.deadline)) return "请核对截止时间，填写真实日期（年-月-日），可加具体时刻（时:分）。";
  const materials = data.materialsText.split(/[、，,;；\n]/).map(s => s.trim()).filter(Boolean);
  if (materials.length > 30 || materials.some(s => s.length > 200)) return "材料最多30项，每项最多200字，请核对清单。";
  return "";
}
module.exports = { validDeadline, validate };
