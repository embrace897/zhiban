const config = require('../config');
let initialized = '';
function settings() {
  if (config.transport !== 'cloudbase') return null;
  const c = config.cloudbase || {};
  if (config.demo || !/^[a-z0-9][a-z0-9_-]{2,100}$/i.test(c.env || '') ||
      !/^[a-z][a-z0-9-]{0,62}$/.test(c.service || '') || /REPLACE|PLACEHOLDER/i.test(c.env))
    throw {message: '云托管环境与服务尚未配置，请联系管理员。'};
  return c;
}
function stamp() {
  const c = settings();
  return c ? 'cloudbase|' + c.env + '|' + c.service : '';
}
function send(options) {
  const c = settings();
  if (!c) {
    const {baseUrl, path: _path, ...request} = options;
    return wx.request(request);
  }
  if (!wx.cloud || typeof wx.cloud.init !== 'function' || typeof wx.cloud.callContainer !== 'function')
    throw {message: '当前微信不支持云托管，请升级微信后重试。'};
  if (initialized !== c.env) {
    wx.cloud.init({env: c.env, traceUser: false});
    initialized = c.env;
  }
  const {url, path: explicitPath, ...request} = options;
  // Only relative business paths leave the client. Never fall back to HTTP.
  const base = typeof options.baseUrl === 'string' ? options.baseUrl : '';
  const path = typeof explicitPath === 'string' ? explicitPath : String(url || '').slice(base.length);
  if (!/^\/(?:api\/|health$)/.test(path) || /[\r\n#]/.test(path))
    throw {message: '云托管请求路径无效。'};
  delete request.baseUrl;
  delete request.header['X-Zhiban-Demo-Key'];
  return wx.cloud.callContainer({...request, config: {env: c.env}, path,
    timeout: Math.min(request.timeout, 60000), header: {...request.header, 'X-WX-SERVICE': c.service}});
}
module.exports = {send, stamp};
