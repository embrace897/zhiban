// 仅显示本地平台API诊断；不保存、不上传，不输出请求对象或设备标识。
function describe(error, secrets = []) {
  let message = String(error && (error.errMsg || error.message) || "接口未返回具体原因");
  for (const secret of secrets) if (typeof secret === "string" && secret) message = message.split(secret).join("[已隐藏]");
  message = message
    .replace(/https?:\/\/\S+/g, "[地址]")
    .replace(/wx[a-fA-F0-9]{16}/g, "[AppID]").slice(0, 220);
  const code = error && error.errCode;
  const errno = error && error.errno;
  const numeric = value => typeof value === "number" && Number.isFinite(value) || typeof value === "string" && /^-?\d{1,12}$/.test(value);
  return message + (numeric(code) ? "（错误码 " + code + "）" : "") + (numeric(errno) ? "（errno " + errno + "）" : "");
}
module.exports = { describe };
