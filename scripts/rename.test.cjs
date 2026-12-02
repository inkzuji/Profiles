const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const test = require("node:test");

const script = fs.readFileSync(path.join(__dirname, "rename.js"), "utf8");
const notices = [
  "过滤掉14条线路", "建议：感到卡顿请切换到专线节点",
  "放丢失官网:https://love.p6m6.com", "放丢失官网2:https://love2.p6m6.com",
  "**&#x653E;丢失官网:[https://love.p6m6.com](https://love.p6m6.com)**",
  "剩余流量：100GB", "套餐到期：2026-10-01", "距离下次重置剩余：9 天",
  "联通移动用中转，全红更新订阅", "到期：2026-11-01", "有效期：2026-11-01",
  "剩余：10GB", "流量：100GB", "客服 TG: support", "订阅更新",
];

function runNodes(nodes, args = {}) {
  const context = vm.createContext({ $arguments: args });
  vm.runInContext(script, context);
  return Array.from(context.operator(nodes), (node) => ({ ...node }));
}

function run(names, args = {}) {
  return runNodes(names.map((name) => ({ name })), args).map((node) => node.name);
}

test("filter按原名包含匹配，支持单项、多项、大小写及URL编码", () => {
  const names = ["香港测试01", "美国备用家宽", "**【1x】中转|美国AT&T静态第3车🇺🇸**", "日本GPT", "日本正常"];
  assert.deepEqual(run(names, { filter: "测试" }), names.slice(1));
  for (const filter of [" 测试 , 备用 , 第3车 , gpt , , ", encodeURIComponent(" 测试 , 备用 , 第3车 , gpt , , ")]) {
    assert.deepEqual(run(names, { filter }), ["日本正常"]);
  }
});

test("filter空值或未匹配文本不改变现有结果", () => {
  const names = ["日本hy2", "香港测试01", notices[0]];
  for (const rename of ["off", "on"]) {
    const expected = run(names, { rename });
    for (const filter of [undefined, null, "", " , , ", "不存在的文本"]) {
      assert.deepEqual(run(names, { rename, filter }), expected);
    }
  }
});

test("filter独立于rename，关闭重命名时保留剩余原名、公告、顺序及连接字段", () => {
  const nodes = [
    { name: "日本正常", type: "vless", server: "example.invalid" },
    { name: "香港测试01", type: "hysteria2" },
    { name: notices[0], type: "ss" },
  ];
  const original = structuredClone(nodes);
  for (const rename of [undefined, "off"]) {
    assert.deepEqual(runNodes(nodes, { rename, filter: "测试" }), [nodes[0], nodes[2]]);
  }
  assert.deepEqual(nodes, original);
});

test("filter去除当前机场前缀后匹配，不匹配后来生成的名称", () => {
  const names = ["[测试机场] 日本正常", "[测试机场] 香港测试01"];
  assert.deepEqual(run(names, { name: "测试机场", filter: "测试" }), ["[测试机场] 日本正常"]);
  assert.deepEqual(run(["JP01"], { rename: "on", name: "机场A", filter: "日本" }), ["[机场A] 🇯🇵 日本"]);
});

test("filter将正则符号和加号视为普通文本，仅逗号分隔", () => {
  for (const filter of ["*", "[", ".", "测试+备用"]) {
    const names = [`日本${filter}01`, "香港正常"];
    assert.deepEqual(run(names, { filter }), ["香港正常"]);
  }
  assert.deepEqual(run(["日本测试", "香港备用"], { filter: "测试+备用" }), ["日本测试", "香港备用"]);
});

test("filter在重命名和分组编号前生效，剩余节点连续编号且单例省号", () => {
  const names = ["日本01", "日本02测试", "日本03", "日本04测试"];
  assert.deepEqual(run(names, { rename: "on", filter: "测试" }), ["🇯🇵 日本 01", "🇯🇵 日本 02"]);
  assert.deepEqual(run(names, { rename: "on", filter: "测试,日本03" }), ["🇯🇵 日本"]);
  assert.deepEqual(run(["日本测试", notices[0]], { rename: "on", filter: "测试" }), []);
});

// 验收输出契约：类型分组不能被打断；一条无序号，多条从01连续编号。
function assertGroups(names) {
  const groups = names.map((name) => {
    assert.match(name, /^(?:\[[^\]]+\] )?[🇦-🇿]{2} [\u4e00-\u9fff]+(?: \[[^\]]+\])*(?: \d{2,})?$/u);
    const region = name.match(/[🇦-🇿]{2} ([\u4e00-\u9fff]+)/u)[1];
    const tags = Array.from(name.matchAll(/\[([^\]]+)\]/g), (match) => match[1]);
    const nodeType = tags.find((tag) => /家宽|AT&T|hinet|seednet|静态/i.test(tag)) || "";
    return `${region}|${nodeType}`;
  });
  const totals = new Map();
  groups.forEach((group) => totals.set(group, (totals.get(group) || 0) + 1));
  const counts = new Map();
  const seen = new Set();
  let previous;
  names.forEach((name, index) => {
    const group = groups[index];
    if (group !== previous) {
      assert.ok(!seen.has(group), `类型分组不应被打断：${group}`);
      seen.add(group);
      previous = group;
    }
    const count = (counts.get(group) || 0) + 1;
    counts.set(group, count);
    if (totals.get(group) === 1) assert.doesNotMatch(name, / \d+$/, name);
    else assert.equal(name.match(/ (\d+)$/)?.[1], String(count).padStart(2, "0"), name);
  });
}

test("关闭重命名时保留全部名称、公告和顺序，只独立添加机场名前缀", () => {
  const names = [...notices, "香港测试01", "美国备用家宽", "日本hy2 IPLC"];
  for (const rename of [undefined, false, "false", "off"]) {
    assert.deepEqual(run(names, { rename, hide: "type,protocol,business" }), names);
    assert.deepEqual(run(names, { rename, name: "机场A", hide: "business" }), names.map((name) => `[机场A] ${name}`));
  }
});

test("机场名前缀支持编码、已有括号和重复执行", () => {
  for (const name of ["机场A", "[机场A]", "%E6%9C%BA%E5%9C%BAA", "%5B%E6%9C%BA%E5%9C%BAA%5D"]) {
    const result = run(["日本高速01", "[机场A] 香港01", notices[0]], { name });
    assert.deepEqual(result, ["[机场A] 日本高速01", "[机场A] 香港01", `[机场A] ${notices[0]}`]);
    assert.deepEqual(run(result, { name }), result);
  }
});

test("启用格式正确，单节点组省略01，台湾仍用中国旗帜", () => {
  for (const rename of [true, "true", "on"]) {
    assert.deepEqual(run(["【车】美国AT&T静态vless【6x】"], { rename, name: "机场A" }), [
      "[机场A] 🇺🇸 美国 [静态] [vless] [6x]",
    ]);
  }
  assert.deepEqual(run(["日本高速01", "台湾hy2家宽"], { rename: "on" }), ["🇨🇳 台湾 [家宽] [hy2]", "🇯🇵 日本"]);
});

test("补回紧凑代码、单字地区和旧别名写法", () => {
  for (const [name, expected] of [
    ["HK01", "🇭🇰 香港"], ["JP01", "🇯🇵 日本"], ["US01", "🇺🇸 美国"],
    ["UK01", "🇬🇧 英国"], ["nl01", "🇳🇱 荷兰"], ["台01", "🇨🇳 台湾"],
    ["韩01", "🇰🇷 韩国"], ["呼港01", "🇭🇰 香港"], ["京日01", "🇯🇵 日本"],
    ["杭美01", "🇺🇸 美国"], ["滬德01", "🇩🇪 德国"], ["哥伦布01", "🇺🇸 美国"],
    ["孟加拉01", "🇧🇩 孟加拉国"], ["波黑共和国01", "🇧🇦 波斯尼亚和黑塞哥维那"],
  ]) assert.deepEqual(run([name], { rename: "on" }), [expected], name);
});

test("出口优先、地区文字优先于错误旗帜，恢复简写不误识别品牌和带宽", () => {
  for (const [name, expected] of [
    ["HK>日本🇯🇵01【1.8X】", "🇯🇵 日本 [1.8x]"], ["HK>JP01", "🇯🇵 日本"],
    ["HK>休斯顿🇺🇸01【1X】", "🇺🇸 美国"], ["🇨🇳台湾高速01|BGP|流媒体", "🇨🇳 台湾"],
    ["[01]台湾hinet家宽🇨🇳hy2", "🇨🇳 台湾 [家宽] [hy2]"], ["nl nat落地", "🇳🇱 荷兰"],
    ["hinet家宽", "hinet家宽"], ["印度尼西亚01", "🇮🇩 印度尼西亚"],
    ["🇺🇸AT&T静态vless", "🇺🇸 美国 [静态] [vless]"], ["🇯🇵高速10GB", "🇯🇵 日本"],
    ["🇯🇵vless01", "🇯🇵 日本 [vless]"],
  ]) assert.deepEqual(run([name], { rename: "on" }), [expected], name);
});

test("协议优先读实际字段并统一别名，连接类型不随隐藏而改变", () => {
  const node = { name: "美国AT&T静态vless", type: "hysteria2", server: "example.invalid" };
  assert.deepEqual(runNodes([node], { rename: "on" }), [{ ...node, name: "🇺🇸 美国 [静态] [hy2]" }]);
  assert.deepEqual(runNodes([node], { rename: "on", hide: "protocol" }), [{ ...node, name: "🇺🇸 美国 [静态]" }]);
  for (const protocol of ["hy2", "hysteria2", "HYSTERIA2"]) {
    assert.deepEqual(run([`日本${protocol}`], { rename: "on" }), ["🇯🇵 日本 [hy2]"]);
  }
});

test("完整家宽属性保留且不重复生成家宽标签", () => {
  for (const [name, expected] of [
    ["台湾hinet动态家宽01hy2", "🇨🇳 台湾 [动态家宽] [hy2]"],
    ["台湾hinet静态家宽01", "🇨🇳 台湾 [静态家宽]"],
    ["美国家宽01", "🇺🇸 美国 [家宽]"], ["美国动态家宽01", "🇺🇸 美国 [动态家宽]"],
    ["美国静态家宽01", "🇺🇸 美国 [静态家宽]"], ["美国AT&T静态vless", "🇺🇸 美国 [静态] [vless]"],
  ]) assert.deepEqual(run([name], { rename: "on" }), [expected], name);
});

test("倍率兼容原写法和小数精度，带宽和协议数字不是倍率", () => {
  for (const label of ["【0.01x】", "[0.01X]", "0.01×", "0.01倍", "倍率0.01", "x0.01"]) {
    assert.deepEqual(run([`日本${label}`], { rename: "on" }), ["🇯🇵 日本 [0.01x]"], label);
  }
  assert.deepEqual(run(["日本ˣ²"], { rename: "on" }), ["🇯🇵 日本 [2x]"]);
  assert.deepEqual(run(["日本樱花10gbps🌸hy2"], { rename: "on" }), ["🇯🇵 日本 [hy2]"]);
});

test("1倍和未标注倍率隐藏，多条同类型节点仍从01编号", () => {
  assert.deepEqual(run(["日本02【1x】", "日本01", "日本03【1.0X】"], { rename: "on" }), [
    "🇯🇵 日本 01", "🇯🇵 日本 02", "🇯🇵 日本 03",
  ]);
});

test("地区既有顺序保留，其他代码排序，未知地区保留原名置后", () => {
  const names = ["未知节点", "德国", "加拿大", "英国", "美国", "新加坡", "韩国", "日本", "台湾", "澳门", "香港"];
  assert.deepEqual(run(names, { rename: "on" }), [
    "🇭🇰 香港", "🇲🇴 澳门", "🇨🇳 台湾", "🇯🇵 日本", "🇰🇷 韩国", "🇸🇬 新加坡",
    "🇺🇸 美国", "🇬🇧 英国", "🇨🇦 加拿大", "🇩🇪 德国", "未知节点",
  ]);
  assert.deepEqual(run(["NetEase Music", "网易云", "Home [123]"], { rename: "on" }), ["NetEase Music", "网易云", "Home [123]"]);
});

test("同类型相邻，倍率和协议不重置组内编号，单例类型无序号", () => {
  const nodes = [
    { name: "日本10vless【2x】", id: "v10" }, { name: "日本02vless【2x】", id: "v2" },
    { name: "日本vless【10x】", id: "v-high" }, { name: "日本hy2", id: "hy-unknown" },
    { name: "日本hy2【2x】", id: "hy2" }, { name: "日本hy2家宽【6x】", id: "hy-home" },
  ];
  const result = runNodes(nodes, { rename: "on" });
  assert.deepEqual(result.map((node) => node.id), ["hy-unknown", "hy2", "v2", "v10", "v-high", "hy-home"]);
  assert.deepEqual(result.map((node) => node.name), [
    "🇯🇵 日本 [hy2] 01", "🇯🇵 日本 [hy2] [2x] 02", "🇯🇵 日本 [vless] [2x] 03",
    "🇯🇵 日本 [vless] [2x] 04", "🇯🇵 日本 [vless] [10x] 05", "🇯🇵 日本 [家宽] [hy2] [6x]",
  ]);
});

test("公告恢复过滤范围，在地区识别之前清理客服TG，真实备用测试线路保留", () => {
  assert.deepEqual(run(notices, { rename: "on" }), []);
  assert.deepEqual(run(["客服 TG: support"], { rename: "on" }), []);
  assert.deepEqual(run(["香港测试01", "美国备用家宽", "香港客服专线"], { rename: "on" }), [
    "🇭🇰 香港 [专线] 01", "🇭🇰 香港 02", "🇺🇸 美国 [家宽]",
  ]);
});

test("编号至少两位且超过99不截断，未知重名仍无冲突", () => {
  const result = run(Array.from({ length: 101 }, (_, index) => `日本${index + 1}`), { rename: "on" });
  assert.equal(result[0], "🇯🇵 日本 01");
  assert.equal(result[99], "🇯🇵 日本 100");
  assert.equal(result[100], "🇯🇵 日本 101");
  const unknown = run(["自定义线路", "自定义线路", "自定义线路 01"], { rename: "on" });
  assert.equal(new Set(unknown).size, 3);
  assert.equal(unknown.length, 3);
});

test("多条、单例和业务标签重命名后再次执行保持相同输出", () => {
  const args = { name: "机场A", rename: "on" };
  const result = run(["日本hy2动态家宽【3x】02", "日本hy2动态家宽【3x】01", "台湾vless家宽 IPLC GPT"], args);
  assert.deepEqual(run(result, args), result);
});

test("只修改名称和顺序，原始对象及所有连接配置保留，blockquic不恢复", () => {
  const nodes = [
    { name: "美国vless备用", type: "hysteria2", server: "example.invalid", port: 443, password: "test-only", "block-quic": "on", tls: { enabled: true } },
    { name: "日本", type: "vless", uuid: "test-only", network: "ws", "ws-opts": { path: "/sample" } },
  ];
  const original = structuredClone(nodes);
  const result = runNodes(nodes, { rename: "on", blockquic: "off" });
  assert.deepEqual(nodes, original);
  assert.deepEqual(result.map(({ name, ...connection }) => connection), [
    (({ name, ...connection }) => connection)(original[1]), (({ name, ...connection }) => connection)(original[0]),
  ]);
});

const fixtureDirectory = path.join(__dirname, "..", "订阅");
const fixtureCounts = [25, 27, 53, 18, 76];
const fixtureFiles = fixtureCounts.map((count, index) => path.join(fixtureDirectory, `订阅-0${index + 1}.yaml`));
test("五份样本仍保留199条节点，类型分组连续、单例无序号、输出幂等", {
  skip: fixtureFiles.some((file) => !fs.existsSync(file)) && "本地订阅名称样本未随仓库提交",
}, () => {
  const fixtures = fixtureFiles.map((file) => fs.readFileSync(file, "utf8").split(/\r?\n/).filter(Boolean));
  assert.equal(fixtures.flat().length, 216);
  const results = fixtures.map((names) => run(names, { name: "机场A", rename: "on" }));
  assert.deepEqual(results.map((names) => names.length), fixtureCounts);
  assert.equal(results.flat().length, 199);
  results.forEach((names) => {
    assert.equal(new Set(names).size, names.length);
    assertGroups(names);
    assert.deepEqual(run(names, { name: "机场A", rename: "on" }), names);
  });
});

test("hide保持多值、逗号加号、编码、大小写与完整标签匹配", () => {
  for (const hide of ["type,protocol", " TYPE + Protocol ", encodeURIComponent(" [TYPE] , [Protocol] ")]) {
    assert.deepEqual(run(["日本hy2动态家宽【3x】"], { rename: "on", name: "机场A", hide }), ["[机场A] 🇯🇵 日本 [3x]"]);
  }
  assert.deepEqual(run(["日本hy2动态家宽【3x】"], { rename: "on", hide: "[动态家宽], [HY2], [3X]" }), ["🇯🇵 日本"]);
  assert.deepEqual(run(["日本hy2动态家宽【3x】"], { rename: "on", hide: "家宽,hy2" }), ["🇯🇵 日本 [动态家宽] [3x]"]);
});

test("不传hide、空值或未匹配项保持默认输出", () => {
  const names = ["日本hy2动态家宽【3x】", "日本vless家宽 IPLC"];
  const expected = run(names, { rename: "on" });
  for (const hide of [undefined, "", " , + ", "不匹配的标签"]) assert.deepEqual(run(names, { rename: "on", hide }), expected);
});

test("未知地区仍保留原名，不被标签隐藏和单例省号改变", () => {
  const original = "自定义线路 [hy2] [动态家宽] [3x]";
  assert.deepEqual(run([original], { rename: "on", name: "机场A", hide: "type,protocol,multiplier,business" }), [`[机场A] ${original}`]);
});

test("隐藏字段不参与类型、协议和倍率排序，hide不改变实际连接字段", () => {
  for (const [hide, names] of [
    ["type", ["日本01vless静态家宽", "日本02vless家宽"]],
    ["protocol", ["日本01vless", "日本02hy2"]], ["multiplier", ["日本01【6x】", "日本02【3x】"]],
  ]) {
    const nodes = names.map((name, index) => ({ name, id: index }));
    const result = runNodes(nodes, { rename: "on", hide });
    assert.deepEqual(result.map((node) => node.id), [0, 1], hide);
    assert.deepEqual(result.map((node) => Number(node.name.match(/ (\d+)$/)[1])), [1, 2]);
  }
  const nodes = [
    { name: "日本01动态家宽 IPLC【6x】", type: "hysteria2", server: "example.invalid" },
    { name: "日本02家宽 GPT【3x】", type: "vless", uuid: "test-only" },
  ];
  const args = { rename: "on", name: "机场A", hide: "type,protocol,multiplier,business" };
  const result = runNodes(nodes, args);
  assert.deepEqual(result.map((node) => node.name), ["[机场A] 🇯🇵 日本 01", "[机场A] 🇯🇵 日本 02"]);
  assert.deepEqual(result.map(({ name, ...connection }) => connection), nodes.map(({ name, ...connection }) => connection));
  assert.deepEqual(runNodes(result, args), result);
});

test("同地区同类型跨协议倍率与业务标签不断号，换地区/类型后重置", () => {
  const names = ["日本hy2家宽【3x】", "日本vless家宽 GPT【6x】", "日本", "日本动态家宽【2x】", "美国hy2家宽"];
  const result = run(names, { rename: "on" });
  assert.deepEqual(result.filter((name) => name.includes("日本") && name.includes("[家宽]")), [
    "🇯🇵 日本 [家宽] [hy2] [3x] 01", "🇯🇵 日本 [家宽] [vless] [GPT] [6x] 02",
  ]);
  assert.ok(result.includes("🇯🇵 日本"));
  assert.ok(result.includes("🇯🇵 日本 [动态家宽] [2x]"));
  assert.ok(result.includes("🇺🇸 美国 [家宽] [hy2]"));
});

test("隐藏类型后合并分组，原先单例变为多节点后重新生成连续编号", () => {
  const names = ["日本家宽", "日本动态家宽", "日本静态家宽"];
  const result = run(names, { rename: "on" });
  assert.equal(result.length, 3);
  result.forEach((name) => assert.doesNotMatch(name, / \d+$/));
  const hidden = run(names, { rename: "on", hide: "type" });
  assert.deepEqual(hidden, ["🇯🇵 日本 01", "🇯🇵 日本 02", "🇯🇵 日本 03"]);
  assert.deepEqual(run(hidden, { rename: "on", hide: "type" }), hidden);
});

test("业务标签支持同时保留多个、固定顺序去重，置于倍率之前", () => {
  assert.deepEqual(run(["香港 IPLC GPT 专线 IPLC gpt"], { rename: "on" }), ["🇭🇰 香港 [IPLC] [专线] [GPT]"]);
  assert.deepEqual(run(["香港hy2动态家宽 GPT IEPL IPLC【3x】"], { rename: "on" }), [
    "🇭🇰 香港 [动态家宽] [hy2] [IPLC] [IEPL] [GPT] [3x]",
  ]);
});

test("恢复旧业务标签英文和中文写法，家宽不重复保留", () => {
  for (const [input, label] of [
    ["IPLC", "IPLC"], ["IEPL", "IEPL"], ["Kern", "核心"], ["Edge", "边缘"],
    ["Pro", "高级"], ["Std", "标准"], ["Exp", "实验"], ["Biz", "商宽"], ["Game", "游戏"],
    ["Buy", "购物"], ["Zx", "专线"], ["LB", "LB"], ["cloudflare", "CF"],
    ["CF", "CF"], ["UDP", "UDP"], ["GPT", "GPT"], ["UDPN", "UDPN"],
    ["核心", "核心"], ["商宽", "商宽"], ["专线", "专线"], ["游戏", "游戏"],
  ]) assert.deepEqual(run([`香港 ${input}`], { rename: "on" }), [`🇭🇰 香港 [${label}]`], input);
  assert.deepEqual(run(["香港家宽"], { rename: "on" }), ["🇭🇰 香港 [家宽]"]);
  assert.deepEqual(run(["香港 UDPN"], { rename: "on" }), ["🇭🇰 香港 [UDPN]"]);
});

test("业务标签可整类隐藏或精确多选隐藏，不误隐藏其他业务标签", () => {
  const names = ["香港hy2动态家宽 IPLC IEPL GPT 游戏 专线【3x】"];
  assert.deepEqual(run(names, { rename: "on", hide: "business" }), ["🇭🇰 香港 [动态家宽] [hy2] [3x]"]);
  assert.deepEqual(run(names, { rename: "on", hide: "IPLC,游戏" }), ["🇭🇰 香港 [动态家宽] [hy2] [IEPL] [专线] [GPT] [3x]"]);
  assert.deepEqual(run(names, { rename: "on", hide: encodeURIComponent("[business],protocol,type,multiplier") }), ["🇭🇰 香港"]);
});

test("业务标签不改变地区类型分组与倍率协议排序，并可重复执行", () => {
  const nodes = [
    { name: "日本01vless IPLC【3x】", id: "three" }, { name: "日本02hy2 GPT【2x】", id: "two" },
    { name: "日本03hy2家宽 专线【0.1x】", id: "home" },
  ];
  const args = { rename: "on" };
  const result = runNodes(nodes, args);
  assert.deepEqual(result.map((node) => node.id), ["two", "three", "home"]);
  assert.deepEqual(result.map((node) => node.name), [
    "🇯🇵 日本 [hy2] [GPT] [2x] 01", "🇯🇵 日本 [vless] [IPLC] [3x] 02", "🇯🇵 日本 [家宽] [hy2] [专线] [0.1x]",
  ]);
  assert.deepEqual(runNodes(result, args), result);
});

test("订阅05隐藏类型后仍保留76条，业务标签不重置分组编号", {
  skip: !fs.existsSync(fixtureFiles[4]) && "本地订阅名称样本未随仓库提交",
}, () => {
  const names = fs.readFileSync(fixtureFiles[4], "utf8").split(/\r?\n/).filter(Boolean);
  const args = { name: "订阅-05", rename: "on", hide: "type" };
  const result = run(names, args);
  assert.equal(result.length, 76);
  assert.equal(new Set(result).size, 76);
  result.forEach((name) => assert.doesNotMatch(name, /家宽|AT&T|hinet|seednet/));
  assertGroups(result);
  assert.deepEqual(run(result, args), result);
});

test("订阅05隐藏协议和业务标签后，香港既有类型排序及编号保持不变", {
  skip: !fs.existsSync(fixtureFiles[4]) && "本地订阅名称样本未随仓库提交",
}, () => {
  const names = fs.readFileSync(fixtureFiles[4], "utf8").split(/\r?\n/).filter(Boolean);
  const args = { name: "订阅-05", rename: "on", hide: "protocol,business" };
  const result = run(names, args);
  assert.deepEqual(result.filter((name) => name.includes(" 香港 ")), [
    "[订阅-05] 🇭🇰 香港 [3x] 01", "[订阅-05] 🇭🇰 香港 [6x] 02",
    "[订阅-05] 🇭🇰 香港 [动态家宽] 01", "[订阅-05] 🇭🇰 香港 [动态家宽] 02",
    "[订阅-05] 🇭🇰 香港 [动态家宽] 03", "[订阅-05] 🇭🇰 香港 [动态家宽] 04",
    "[订阅-05] 🇭🇰 香港 [动态家宽] 05", "[订阅-05] 🇭🇰 香港 [动态家宽] [3x] 06",
    "[订阅-05] 🇭🇰 香港 [动态家宽] [3x] 07", "[订阅-05] 🇭🇰 香港 [动态家宽] [6x] 08",
    "[订阅-05] 🇭🇰 香港 [动态家宽] [6x] 09",
  ]);
  assert.equal(result.length, 76);
  assertGroups(result);
  assert.deepEqual(run(result, args), result);
});

test("保留业务标签后首次仍按原名自然排序，重复执行不抢占连续编号", () => {
  const args = { name: "机场A", rename: "on" };
  const result = run(["台湾-优化01", "台湾-优化02-GPT", "台湾-优化03"], args);
  assert.deepEqual(result, [
    "[机场A] 🇨🇳 台湾 01", "[机场A] 🇨🇳 台湾 [GPT] 02", "[机场A] 🇨🇳 台湾 03",
  ]);
  assert.deepEqual(run(result, args), result);
});


test("业务标签显示或隐藏都不改变原名自然次排序", () => {
  const nodes = [{ name: "日本01 IPLC", id: "tagged" }, { name: "日本02", id: "plain" }];
  const args = { rename: "on" };
  const result = runNodes(nodes, args);
  assert.deepEqual(result.map((node) => node.id), ["tagged", "plain"]);
  assert.deepEqual(result.map((node) => node.name), ["🇯🇵 日本 [IPLC] 01", "🇯🇵 日本 02"]);
  assert.deepEqual(runNodes(result, args), result);
  assert.deepEqual(runNodes(nodes, { ...args, hide: "business" }).map((node) => node.id), ["tagged", "plain"]);
});

test("结构明确的日期、联系、网址和英文公告也过滤，关闭重命名仍保留", () => {
  const names = ["到期2027-01-01", "剩余10GB", "有效期：长期有效", "客服@support", "网址：https://example.invalid", "版本：v2", "TOTAL: 100GB", "EMAIL: support@example.invalid", "获取最新订阅"];
  assert.deepEqual(run(names, { rename: "on" }), []);
  assert.deepEqual(run(names, { rename: "off" }), names);
  assert.deepEqual(run(["日本游戏", "香港客服专线", "美国备用家宽"], { rename: "on" }), [
    "🇭🇰 香港 [专线]", "🇯🇵 日本 [游戏]", "🇺🇸 美国 [家宽]",
  ]);
});

test("hinet与seednet合并到同一家宽类型，按倍率排序并连续编号", () => {
  const args = { rename: "on" };
  const names = ["台湾seednet动态家宽【6x】", "台湾hinet动态家宽【3x】", "台湾动态家宽"];
  const result = run(names, args);
  assert.deepEqual(result, [
    "🇨🇳 台湾 [动态家宽] 01", "🇨🇳 台湾 [动态家宽] [3x] 02", "🇨🇳 台湾 [动态家宽] [6x] 03",
  ]);
  assert.deepEqual(run(result, args), result);
  assert.deepEqual(run(names, { ...args, hide: "动态家宽" }), [
    "🇨🇳 台湾 01", "🇨🇳 台湾 [3x] 02", "🇨🇳 台湾 [6x] 03",
  ]);
});

test("去除家宽供应商并简化AT&T静态标签后保留属性，关闭rename时原名不变", () => {
  for (const [name, expected] of [
    ["台湾seednet家宽", "🇨🇳 台湾 [家宽]"],
    ["台湾seednet静态家宽", "🇨🇳 台湾 [静态家宽]"],
    ["台湾HINET动态家宽", "🇨🇳 台湾 [动态家宽]"],
    ["美国AT&T静态hy2", "🇺🇸 美国 [静态] [hy2]"],
  ]) {
    assert.deepEqual(run([name], { rename: "on" }), [expected]);
    assert.deepEqual(run([name], { rename: "off" }), [name]);
  }
});

test("带车与不带车的AT&T静态合并分组并连续编号", () => {
  const names = ["【车】美国AT&T静态vless", "【车】美国AT&T静态hy2", "美国AT&T静态hy2"];
  const args = { rename: "on", name: "机场A" };
  const result = run(names, args);
  assert.deepEqual(result, [
    "[机场A] 🇺🇸 美国 [静态] [hy2] 01",
    "[机场A] 🇺🇸 美国 [静态] [hy2] 02",
    "[机场A] 🇺🇸 美国 [静态] [vless] 03",
  ]);
  assert.deepEqual(run(result, args), result);
  assert.deepEqual(run(names, { ...args, hide: "静态" }), [
    "[机场A] 🇺🇸 美国 [hy2] 01", "[机场A] 🇺🇸 美国 [hy2] 02", "[机场A] 🇺🇸 美国 [vless] 03",
  ]);
  assert.deepEqual(run(names, { rename: "off" }), names);
});

test("车和第四不生成特殊标签，其他类型保持既有规则", () => {
  for (const [name, expected] of [
    ["【车】日本动态家宽hy2", "🇯🇵 日本 [动态家宽] [hy2]"],
    ["【车】美国AT&T动态家宽hy2", "🇺🇸 美国 [AT&T动态家宽] [hy2]"],
    ["美国AT&T静态四", "🇺🇸 美国 [静态]"],
    ["【第四】美国AT&T静态", "🇺🇸 美国 [静态]"],
  ]) assert.deepEqual(run([name], { rename: "on" }), [expected]);
});

test("第3车AT&T静态只保留静态标签，1倍和单例序号省略", () => {
  const names = ["**【1x】中转|美国AT&T静态第3车🇺🇸**"];
  const args = { rename: "on" };
  const result = run(names, args);
  assert.deepEqual(result, ["🇺🇸 美国 [静态]"]);
  assert.deepEqual(run(result, args), result);
});
