const config = require("../config");
const connection = require("./connection");
let pendingLogin = null;
let pendingConnection = "";
let changingExperience = false;
const experienceKey = "zhibanExperience";
function connectionStamp() {
  const e = connection.current();
  return e.baseUrl + "|" + e.key;
}
function isExperience() {
  const saved = wx.getStorageSync(experienceKey);
  return !!(config.demo && saved && saved.connection === connectionStamp() &&
    saved.token === wx.getStorageSync("zhibanToken"));
}
function networkMessage(error, method) {
  const detail = String((error && error.errMsg) || "").toLowerCase();
  if (/url not in domain list|not in domain|合法域名/.test(detail))
    return "请求域名未获微信配置许可，请联系管理员核对服务器域名。";
  if (/ssl|certificate|cert_|tls/.test(detail))
    return "服务器安全连接失败，请联系管理员检查HTTPS证书和有效期。";
  if (/timeout|timed out/.test(detail))
    return method === "GET"
      ? "连接超时，请检查网络及后端是否运行，再重新连接。"
      : "请求超时，操作结果尚未确认。请先刷新查看结果，避免重复提交。";
  return config.demo
    ? "无法连接服务。请确认后端已启动；手机联调请检查同一Wi-Fi、服务器地址及临时访问码。"
    : "无法连接服务，请检查网络，稍后重试或联系管理员。";
}
function raw(path, method, data, token) {
  const endpoint = connection.requestEndpoint();
  return new Promise((resolve, reject) =>
    wx.request({
      url: endpoint.baseUrl + path,
      method,
      data,
      timeout: /\/ask$/.test(path) ? 65000 : 15000,
      header: {
        "content-type": "application/json",
        Authorization: token ? "Bearer " + token : "",
        "X-Zhiban-Demo-Key": endpoint.key,
      },
      success: (r) => {
        const body = r.data;
        const object = body && typeof body === "object" && !Array.isArray(body);
        if (r.statusCode >= 200 && r.statusCode < 300) {
          if (object && Object.prototype.hasOwnProperty.call(body, "data")) resolve(body.data);
          else reject({ status: r.statusCode, message: "服务器响应格式异常，请联系管理员检查接口或代理配置。" });
        } else reject({
          status: r.statusCode,
          message: object && typeof body.error === "string" && body.error
            ? body.error : "服务请求失败（HTTP " + r.statusCode + "），请稍后重试或联系管理员。",
        });
      },
      fail: (error) => reject({ message: networkMessage(error, method) }),
    }),
  );
}
function login() {
  const endpoint = connection.current();
  const stamp = endpoint.baseUrl + "|" + endpoint.key;
  if (pendingLogin && pendingConnection === stamp) return pendingLogin;
  pendingConnection = stamp;
  pendingLogin = (
    config.demo
      ? Promise.resolve({})
      : new Promise((resolve, reject) =>
          wx.login({ success: resolve, fail: reject }),
        )
  )
    .then((r) => raw("/api/login", "POST", { code: r.code || "" }, ""))
    .then((r) => {
      const current = connection.current();
      if (current.baseUrl + "|" + current.key !== stamp)
        throw { message: "连接已切换，请刷新重试" };
      wx.setStorageSync("zhibanToken", r.token);
      return r.token;
    })
    .finally(() => {
      if (pendingConnection === stamp) pendingLogin = null;
    });
  return pendingLogin;
}
async function request(path, method = "GET", data = {}) {
  const token = wx.getStorageSync("zhibanToken") || (await login());
  try {
    return await raw(path, method, data, token);
  } catch (e) {
    if (e.status === 401) {
      const saved = wx.getStorageSync(experienceKey);
      if (config.demo && saved && saved.token === token && saved.connection === connectionStamp() &&
          wx.getStorageSync("zhibanToken") === token) {
        if (saved.previousToken) wx.setStorageSync("zhibanToken", saved.previousToken);
        else wx.removeStorageSync("zhibanToken");
        wx.removeStorageSync(experienceKey);
        getApp().globalData.selectedAffair = "";
        throw { status: 401, message: "体验已过期，已返回原账户，请刷新后重试" };
      }
      // 并发旧请求的401不能清掉另一请求刚取得的新会话。
      if (wx.getStorageSync("zhibanToken") === token)
        wx.removeStorageSync("zhibanToken");
      throw { status: 401, message: "登录已过期，请刷新后重试" };
    }
    throw e;
  }
}
function error(e) {
  wx.showModal({
    title: "提示",
    content: e.message || "操作失败，请重试",
    showCancel: false,
  });
}
function confirm(content) {
  return new Promise((resolve) =>
    wx.showModal({
      title: "请确认",
      content,
      success: (r) => resolve(r.confirm),
      fail: () => resolve(false),
    }),
  );
}
async function beginExperience() {
  if (!config.demo) throw { message: "正式模式不提供临时演示身份" };
  if (changingExperience || isExperience()) throw { message: "请先退出当前体验再邀请下一位同学" };
  changingExperience = true;
  const stamp = connectionStamp();
  try {
    const result = await request("/api/demo/experience", "POST", { confirmed: true });
    if (stamp !== connectionStamp()) throw { message: "连接已切换，请重新开始体验" };
    const previousToken = wx.getStorageSync("zhibanToken") || "";
    wx.setStorageSync(experienceKey, { previousToken, token: result.token, connection: stamp });
    wx.setStorageSync("zhibanToken", result.token);
    getApp().globalData.selectedAffair = "";
  } finally {
    changingExperience = false;
  }
}
async function endExperience() {
  if (!isExperience()) return;
  const saved = wx.getStorageSync(experienceKey);
  let revoked = false;
  try {
    await raw("/api/logout", "POST", {}, saved.token);
    revoked = true;
  } catch (_) {
    // 即使离线也能返回原身份；失败的服务端注销由短期会话到期兜底。
  }
  if (saved.connection === connectionStamp() && wx.getStorageSync("zhibanToken") === saved.token) {
    if (saved.previousToken) wx.setStorageSync("zhibanToken", saved.previousToken);
    else wx.removeStorageSync("zhibanToken");
    wx.removeStorageSync(experienceKey);
    getApp().globalData.selectedAffair = "";
  }
  return { revoked };
}
module.exports = { request, error, confirm, beginExperience, endExperience, isExperience };
