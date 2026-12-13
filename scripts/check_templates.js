// WCC/WCSC模板检查，验证编译及虚拟节点数据绑定，不代替微信整包/真机验证。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const crypto = require("node:crypto");
const compiler = require("miniprogram-compiler");
const root = path.join(__dirname, "../miniprogram");
const app = JSON.parse(fs.readFileSync(path.join(root, "app.json")));
const wxml = compiler.wxmlToJs(root, {
  wxmlList: app.pages.map((p) => p + ".wxml"),
  wxsList: [],
});
const wxss = compiler.wxssToJs(root, {
  wxssList: ["app.wxss", ...app.pages.map((p) => p + ".wxss")],
});
const warnings = [];
const cssOutput = [];
const context = {
  window: { screen: { width: 390, height: 844 }, devicePixelRatio: 2 },
  navigator: { userAgent: "template-checker" },
  global: {},
  console: {
    log: () => {},
    warn: (...v) => warnings.push(v.join(" ")),
    error: (...v) => warnings.push(v.join(" ")),
  },
};
context.window.__styleSheetManager2__ = {
  addItem: () => {},
  setCss: (key, css) => cssOutput.push(css),
};
function evaluate(code) {
  return vm.runInNewContext("(function(global){" + code + "})", context, {
    timeout: 10000,
  })(context.global);
}
const renderer = evaluate(wxml);
const styles = evaluate(wxss);
for (const file of ["app.wxss", ...app.pages.map((p) => p + ".wxss")]) {
  assert.equal(typeof styles(file), "function", file + " must compile");
  styles(file)();
}
assert.ok(
  cssOutput.some((css) => css.includes("#16776f")),
  "compiled theme styles",
);

const affair = {
  id: "fixture-affair",
  title: "创新竞赛报名（模板样例）",
  deadline: "2026-12-20 18:00",
  location: "学院平台",
  revision: 3,
  status: "active",
  source: "虚构通知原文",
  materials: ["报名表"],
};
const task = {
  id: "fixture-task",
  step_key: "fixture-key",
  title: "准备报名表",
  due: "2026-12-15 12:00",
  done: 0,
  affair_title: affair.title,
  overdue: true,
  dueSoon: false,
};
const payload = {
  title: affair.title,
  kind: "change",
  affair_id: affair.id,
  base_revision: 3,
  skill: "竞赛报名",
  deadline: affair.deadline,
  steps: ["核对条件"],
  materials: ["报名表"],
  warnings: ["核对具体截止时刻"],
  actions: [
    {
      key: task.step_key,
      title: task.title,
      due: task.due,
      old_due: "2026-12-14 12:00",
      done: false,
      retained: true,
    },
  ],
  diff: {
    deadline: ["2026-12-18 18:00", affair.deadline],
    materials: [["报名表"], ["报名表", "承诺书"]],
    location: ["原平台", "学院平台"],
  },
  affected_tasks: [task],
};
const result = {
  task_count: 1,
  status: "succeeded",
  message: "平台任务已生成",
  replayed: false,
  artifact: { filename: "材料提纲.md", content: "# 模板样例提纲" },
};
const data = {
 connection:{baseUrl:"http://192.168.1.2:8788",key:"fixture-key-only",busy:false,status:"尚未连接"},
  home: { affairs: [affair], pending: 1, total: 1, error: "", allowConnection: true, experience: false, busyExperience: false },
  affairs: { items: [affair], error: "" },
  tasks: { items: [task], visibleItems: [task], filter: "all", pending: 1, completed: 0, error: "" },
  assistant: {
    affairs: [affair],
    index: 0,
    question: "准备什么？",
    busy: false,
    showProcess: true,
    reply: {
      mode: "rules",
      answer: "请核对报名表格式",
      tool_trace: [{name: "查询校园资料", status: "completed", detail: "本地MCP只读检索，命中1条"}],
      sources: [
        {
          id: "notice",
          title: "通知来源",
          excerpt: "材料包括报名表",
          start_char: 0,
          end_char: 8,
        },
      ],
      memories_used: ["先看材料"],
    },
  },
  profile: {
    items: [{ id: "m", content: "先看材料" }],
    content: "",
    role: "admin",
    mode: "demo",
    busy: false,
  },
  capture: { ...affair, materialsText: "报名表", parsed: true, busy: false },
  detail: {
    a: {
      ...affair,
      tasks: [task],
      executions: [{ id: "e", plan_id: "p", created: "2026-12-06T00:00:00Z" }],
    },
    busy: false,
  },
  plan: {
    plan: { id: "p", payload, digest: "test-only" },
    result: null,
    busy: false,
    edits: {},
    dirty: true,
    stale: true,
  },
  change: {
    source: "虚构补充通知",
    deadline: affair.deadline,
    location: affair.location,
    materialsText: "报名表",
    busy: false,
  },
  messages: {
    items: [
      {
        id: "msg",
        title: "报名事项",
        body: "平台任务已生成",
        is_read: 0,
        created: "2026-12-06",
      },
    ],
  },
  admin: {
    items: [
      {
        id: "doc",
        title: "资料草稿",
        content: "虚构资料",
        status: "draft",
        valid_until: "2099-01-01",
      },
    ],
    logs: [
      {
        id: "log",
        action: "plan.execute",
        created: "2026-12-06",
        target_id: "p",
      },
    ],
    title: "",
    content: "",
    source_url: "",
    valid_until: "",
    busy: false,
  },
};
const cases = [];
function render(pageName, label, state, expected, absent = []) {
  const tree = renderer("pages/" + pageName + "/index.wxml")(state);
  assert.ok(tree && tree.tag === "wx-page", pageName + " render root");
  function flatten(node) {
    if (typeof node === "string" || typeof node === "number") {
      assert.notEqual(String(node).trim(), ">", pageName + "/" + label + " has dangling markup text");
      return String(node);
    }
    return (node.children || []).map(flatten).join(" ");
  }
  const visible = flatten(tree);
  for (const text of expected)
    assert.ok(
      visible.includes(text),
      pageName + "/" + label + " missing " + text,
    );
  for (const text of absent)
    assert.ok(
      !visible.includes(text),
      pageName + "/" + label + " unexpected " + text,
    );
  cases.push({ page: pageName, state: label, passed: true });
}
for (const pagePath of app.pages) {
  const name = pagePath.split("/")[1];
  let definition;
  vm.runInNewContext(
    fs.readFileSync(path.join(root, pagePath + ".js"), "utf8"),
    { Page: (p) => (definition = p), require: () => ({}) },
  );
  render(name, "initial", definition.data, []);
  render(name, "populated", data[name], []);
}
render("home", "populated-assertions", data.home, [affair.title]);
render("home", "guest-entry", {...data.home,total:0}, ["先用虚构样例体验", "核对通知", "跟进变化"], ["退出体验，返回原账户"]);
render("home", "returning-user-next-task", {...data.home,nextTask:{...task,overdue:false,dueSoon:true}}, ["下一件要办的事",task.title,"24小时内到期","使用指引"], ["核对通知","跟进变化"]);
render("home", "expanded-guide", {...data.home,guideOpen:true}, ["收起使用指引","核对通知","跟进变化"]);
render("home", "active-guest", {...data.home, experience:true}, ["独立体验身份", "退出体验，返回原账户"], ["先用虚构样例体验"]);
render("home", "loading", {...data.home,loading:true,nextTask:task}, ["正在同步你的事务和待办"], ["下一件要办的事",affair.title,"我的事务"]);
render("home", "loading-guest-exit", {...data.home,loading:true,experience:true}, ["退出体验，返回原账户"], ["我的事务"]);
render("change", "guest-change-sample", {...data.change, canSample:true}, ["填入补充通知样例", "新增承诺书"]);
render("capture", "review-fields", data.capture, ["标题", "材料"]);
render(
  "tasks",
  "overdue",
  data.tasks,
  ["已逾期", task.title],
  ["24小时内到期"],
);
render(
  "tasks",
  "soon",
  { items: [{ ...task, overdue: false, dueSoon: true }], visibleItems: [{ ...task, overdue: false, dueSoon: true }] },
  ["24小时内到期"],
  ["已逾期"],
);
render("plan", "pending-change", data.plan, [
  "保存任务日期",
  "重新生成",
  "确认后，再执行",
  "新材料",
]);
render(
  "plan",
  "executed",
  { ...data.plan, dirty: false, stale: false, result },
  ["执行成功", "# 模板样例提纲"],
  ["保存任务日期", "重新生成"],
);
render("assistant", "sources", data.assistant, [
  "通知来源",
  "报名表格式",
  "先看材料",
  "本次处理步骤",
  "本地MCP只读检索，命中1条",
]);
render("tasks", "pending-filter-empty", {items: [{...task,done:1}], visibleItems: [], filter:"pending"}, ["当前待办都完成了"], [task.title]);
render("tasks", "done-filter-empty", {items: [task], visibleItems: [], filter:"done"}, ["还没有已完成的任务"], [task.title]);
render("assistant", "collapsed-process", {...data.assistant,showProcess:false}, ["查看处理过程","通知来源"], ["本次处理步骤","本地MCP只读检索，命中1条"]);
render("tasks", "failed-load", {items:[],visibleItems:[],error:"无法连接",loading:false}, ["无法连接"], ["还没有待办"]);
render(
  "profile",
  "student",
  { ...data.profile, role: "student" },
  ["让助手更懂你"],
  ["资料管理与审计"],
);
render("profile", "admin", data.profile, ["资料管理与审计"]);
assert.deepEqual(warnings, [], "compiled template runtime warnings");
const report = {
  checked_at: new Date().toISOString(),
  tool: "miniprogram-compiler@0.2.3 (bundled WCC/WCSC)",
  compiler_version: (wxml.match(/\/\*([^*]+)\*\//) || [])[1],
  wxml_files: app.pages.length,
  wxss_files: app.pages.length + 1,
  render_cases: cases.length,
  cases,
  sha256: {
    wxml: crypto.createHash("sha256").update(wxml).digest("hex"),
    wxss: crypto.createHash("sha256").update(wxss).digest("hex"),
  },
  scope:
    "Template compilation and virtual-node rendering only. Not current DevTools, full package, device, WeChat login or production validation.",
};
fs.writeFileSync(
  process.env.ZHIBAN_CHECK_OUTPUT || path.join(__dirname, "../docs/assignment-3/template-checks.json"),
  JSON.stringify(report, null, 2) + "\n",
);
console.log(
  `PASS: ${report.wxml_files} WXML + ${report.wxss_files} WXSS compiled; ${cases.length} virtual-node render cases`,
);
