const policy = require("../../utils/privacy");
const api = require("../../utils/api");
const diagnostics = require("../../utils/privacyDiagnostics");
const config = require("../../config");
const files = require("../../utils/files");
const acceptanceArtifacts = require("../../utils/acceptanceArtifacts");
Page({
  data: { sections: policy.sections, operator: policy.operator, supportEmail: policy.supportEmail,
    privacyEmail: policy.privacyEmail, effectiveDate: policy.effectiveDate,
    privacyNeed: "未检查", privacyContract: "", privacyDiagnostic: "", privacyStateNote: "", authorizationResult: "",
    checking: false, authorizing: false, wechatVersion: "", sdkVersion: "",
    fileTestAllowed: !!config.demo, fileTestBusy: false, fileTestResult: "" },
  async testFile(event) {
    if (!config.demo || this.data.fileTestBusy) return;
    const kind = event && event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.kind || "json";
    if (!["json", "material", "calendar"].includes(kind)) return;
    this.setData({fileTestBusy: true, fileTestResult: "正在生成仅含虚构内容的本地文件…"});
    try {
      const artifact = kind !== "json" ? acceptanceArtifacts[kind] : {filename: "zhiban-share-check.json", content: JSON.stringify({
        schema_version: 1, test_marker: "ZHIBAN_FILE_SHARE_CHECK_V1", generated_at: new Date().toISOString(),
        notice: "仅用于文件分享验收，不是真实账号数据，不产生实际报名。",
        operator: "", support_email: "", privacy_email: "",
        records: [{title: "虚构校园作品交流", materials: ["虚构报名表", "虚构作品说明"]}],
      }, null, 2)};
      await files.exportArtifact(artifact, result => this.setData({fileTestResult: result.message}));
    } catch (error) { this.setData({fileTestResult: error.message || "文件验收未完成，请核对后重试。"}); }
    finally { this.setData({fileTestBusy: false}); }
  },
  checkPrivacy() {
    if (this.data.checking || this.data.authorizing) return;
    this.setData({privacyContract: "", privacyDiagnostic: "", privacyStateNote: "", authorizationResult: ""});
    if (typeof wx.getAppBaseInfo === "function") {
      const info = wx.getAppBaseInfo() || {};
      this.setData({wechatVersion: info.version || "", sdkVersion: info.SDKVersion || ""});
    }
    if (typeof wx.getPrivacySetting !== "function") {
      this.setData({privacyNeed: "无法检查", privacyDiagnostic: "当前微信不支持getPrivacySetting，请升级微信。"}); return;
    }
    this.setData({checking: true, privacyDiagnostic: ""});
    wx.getPrivacySetting({
      success: result => this.setData({privacyNeed: result.needAuthorization === true ? "需要授权" : result.needAuthorization === false ? "当前无需授权" : "状态未知",
        privacyStateNote: result.needAuthorization === false ? "未在后台声明隐私收集类型或此前已同意，都可能显示无需授权。此状态不能证明首次同意或拒绝已通过，请核对后台已生效指引。" : "",
        privacyContract: typeof result.privacyContractName === "string" ? result.privacyContractName : ""}),
      fail: error => this.setData({privacyNeed: "检查失败", privacyContract: "", privacyDiagnostic: diagnostics.describe(error)}),
      complete: () => this.setData({checking: false}),
    });
  },
  testAuthorization() {
    if (this.data.authorizing || this.data.checking) return;
    if (typeof wx.requirePrivacyAuthorize !== "function") {
      this.setData({authorizationResult: "当前微信不支持requirePrivacyAuthorize，请升级微信。本次未读取剪贴板。"}); return;
    }
    this.setData({authorizing: true, authorizationResult: "正在等待微信返回；如出现授权提示，请本人选择。"});
    wx.requirePrivacyAuthorize({
      success: () => this.setData({authorizationResult: "授权接口返回成功。本次未读取剪贴板、未登录、未向知办服务端上传；没有弹窗时不能据此确认拒绝测试通过。"}),
      fail: error => this.setData({authorizationResult: "授权未完成，本次未读取剪贴板、未登录、未向知办服务端上传。" + diagnostics.describe(error)}),
      complete: () => this.setData({authorizing: false}),
    });
  },
  platformPrivacy() {
    if (typeof wx.openPrivacyContract !== "function") {
      api.error({message: "当前微信版本不支持打开平台指引，请升级微信；本页说明仍可阅读。"}); return;
    }
    wx.openPrivacyContract({fail: () => api.error({message: "微信平台指引暂时无法打开。本页是当前功能说明，不代表后台指引已发布，请稍后重试。"})});
  },
  manage() { wx.switchTab({url: "/pages/profile/index"}); },
});
