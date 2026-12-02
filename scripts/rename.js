/**
 * Sub-Store 节点名称整理脚本。
 * 参数示例：#name=机场名&rename=on&hide=type&filter=测试,备用（name、hide、filter 支持 URL 编码）。
 * filter 独立生效：去除当前机场前缀后，原名包含任意过滤文本即丢弃；逗号分隔、忽略大小写及空项，不支持正则。
 * hide 支持逗号或 + 分隔多个值：type 隐藏类型、protocol 隐藏协议、multiplier 隐藏倍率、business 隐藏全部业务标签；
 * 也可指定显示标签的完整内容，如 hide=动态家宽,hy2,3x（忽略大小写，可带方括号）。
 * hide 仅在 rename 开启且地区已识别时生效，只影响名称；隐藏字段也不参与排序。
 * name 独立生效，统一添加 [机场名] 前缀，不重复添加相同前缀。
 * rename 默认关闭；true、"true"、"on" 开启整套固定规则：
 *   [机场名] 地区Emoji 中文地区 [节点类型] [协议] [业务标签...] [倍率] 序号
 * 台湾固定显示 🇨🇳；hysteria2 显示 hy2；1 倍和未知倍率均不显示。
 * 家宽标签省略 hinet、seednet，仅保留家宽及动态/静态属性；AT&T 静态简化为 [静态]。
 * 地区顺序 HK MO TW JP KR SG US GB，其余按代码；地区内按显示的节点类型分组，
 * 未标类型在前，其余类型按自然文本排序；同类型内按倍率升序、协议、原名自然顺序排列。
 * 未标注倍率按 1 倍参与排序，未标协议在前。隐藏类型不参与分组。
 * 每个地区的每种节点类型分别从 01 连续编号，不因协议、业务标签或倍率不同重置；
 * 单组仅一个节点时省略序号，重复执行保持稳定。业务标签可用 hide=IPLC,GPT 等精确隐藏。
 * 开启时过滤明确公告，未知地区保留原名置后；关闭时保留自定义过滤后的原名和原顺序。
 * 仅修改名称及列表顺序，不修改协议或其他连接字段。旧版其余参数不再生效。
 */
const args = typeof $arguments === "undefined" ? {} : $arguments;
const rename = args.rename === true || args.rename === "true" || args.rename === "on";
const rawSource = args.name == null ? "" : String(args.name);
const source = (/%[0-9a-f]{2}/i.test(rawSource) ? decodeURIComponent(rawSource) : rawSource)
  .trim().replace(/^\[([\s\S]*)\]$/, "$1").trim();
const prefix = source ? `[${source}]` : "";
const rawHide = args.hide == null ? "" : String(args.hide);
const hiddenTags = new Set((/%[0-9a-f]{2}/i.test(rawHide) ? decodeURIComponent(rawHide) : rawHide)
  .split(/[,+]/).map((value) => value.trim().replace(/^\[([\s\S]*)\]$/, "$1").trim().toLowerCase())
  .filter(Boolean));
const rawFilter = args.filter == null ? "" : String(args.filter);
const filterTexts = (/%[0-9a-f]{2}/i.test(rawFilter) ? decodeURIComponent(rawFilter) : rawFilter)
  .split(",").map((value) => value.trim().toLowerCase()).filter(Boolean);

// 每一行绑定代码、中文名称和英文名称，避免平行数组索引错位。
const regions = [
  ["HK", "香港", "Hong Kong"],
  ["MO", "澳门", "Macao"],
  ["TW", "台湾", "Taiwan"],
  ["JP", "日本", "Japan"],
  ["KR", "韩国", "Korea"],
  ["SG", "新加坡", "Singapore"],
  ["US", "美国", "United States"],
  ["GB", "英国", "United Kingdom"],
  ["FR", "法国", "France"],
  ["DE", "德国", "Germany"],
  ["AU", "澳大利亚", "Australia"],
  ["AE", "阿联酋", "Dubai"],
  ["AF", "阿富汗", "Afghanistan"],
  ["AL", "阿尔巴尼亚", "Albania"],
  ["DZ", "阿尔及利亚", "Algeria"],
  ["AO", "安哥拉", "Angola"],
  ["AR", "阿根廷", "Argentina"],
  ["AM", "亚美尼亚", "Armenia"],
  ["AT", "奥地利", "Austria"],
  ["AZ", "阿塞拜疆", "Azerbaijan"],
  ["BH", "巴林", "Bahrain"],
  ["BD", "孟加拉国", "Bangladesh"],
  ["BY", "白俄罗斯", "Belarus"],
  ["BE", "比利时", "Belgium"],
  ["BZ", "伯利兹", "Belize"],
  ["BJ", "贝宁", "Benin"],
  ["BT", "不丹", "Bhutan"],
  ["BO", "玻利维亚", "Bolivia"],
  ["BA", "波斯尼亚和黑塞哥维那", "Bosnia and Herzegovina"],
  ["BW", "博茨瓦纳", "Botswana"],
  ["BR", "巴西", "Brazil"],
  ["VG", "英属维京群岛", "British Virgin Islands"],
  ["BN", "文莱", "Brunei"],
  ["BG", "保加利亚", "Bulgaria"],
  ["BF", "布基纳法索", "Burkina-faso"],
  ["BI", "布隆迪", "Burundi"],
  ["KH", "柬埔寨", "Cambodia"],
  ["CM", "喀麦隆", "Cameroon"],
  ["CA", "加拿大", "Canada"],
  ["CV", "佛得角", "CapeVerde"],
  ["KY", "开曼群岛", "CaymanIslands"],
  ["CF", "中非共和国", "Central African Republic"],
  ["TD", "乍得", "Chad"],
  ["CL", "智利", "Chile"],
  ["CO", "哥伦比亚", "Colombia"],
  ["KM", "科摩罗", "Comoros"],
  ["CG", "刚果(布)", "Congo-Brazzaville"],
  ["CD", "刚果(金)", "Congo-Kinshasa"],
  ["CR", "哥斯达黎加", "CostaRica"],
  ["HR", "克罗地亚", "Croatia"],
  ["CY", "塞浦路斯", "Cyprus"],
  ["CZ", "捷克", "Czech Republic"],
  ["DK", "丹麦", "Denmark"],
  ["DJ", "吉布提", "Djibouti"],
  ["DO", "多米尼加共和国", "Dominican Republic"],
  ["EC", "厄瓜多尔", "Ecuador"],
  ["EG", "埃及", "Egypt"],
  ["SV", "萨尔瓦多", "EISalvador"],
  ["GQ", "赤道几内亚", "Equatorial Guinea"],
  ["ER", "厄立特里亚", "Eritrea"],
  ["EE", "爱沙尼亚", "Estonia"],
  ["ET", "埃塞俄比亚", "Ethiopia"],
  ["FJ", "斐济", "Fiji"],
  ["FI", "芬兰", "Finland"],
  ["GA", "加蓬", "Gabon"],
  ["GM", "冈比亚", "Gambia"],
  ["GE", "格鲁吉亚", "Georgia"],
  ["GH", "加纳", "Ghana"],
  ["GR", "希腊", "Greece"],
  ["GL", "格陵兰", "Greenland"],
  ["GT", "危地马拉", "Guatemala"],
  ["GN", "几内亚", "Guinea"],
  ["GY", "圭亚那", "Guyana"],
  ["HT", "海地", "Haiti"],
  ["HN", "洪都拉斯", "Honduras"],
  ["HU", "匈牙利", "Hungary"],
  ["IS", "冰岛", "Iceland"],
  ["IN", "印度", "India"],
  ["ID", "印度尼西亚", "Indonesia"],
  ["IR", "伊朗", "Iran"],
  ["IQ", "伊拉克", "Iraq"],
  ["IE", "爱尔兰", "Ireland"],
  ["IM", "马恩岛", "Isle of Man"],
  ["IL", "以色列", "Israel"],
  ["IT", "意大利", "Italy"],
  ["CI", "科特迪瓦", "Ivory Coast"],
  ["JM", "牙买加", "Jamaica"],
  ["JO", "约旦", "Jordan"],
  ["KZ", "哈萨克斯坦", "Kazakstan"],
  ["KE", "肯尼亚", "Kenya"],
  ["KW", "科威特", "Kuwait"],
  ["KG", "吉尔吉斯斯坦", "Kyrgyzstan"],
  ["LA", "老挝", "Laos"],
  ["LV", "拉脱维亚", "Latvia"],
  ["LB", "黎巴嫩", "Lebanon"],
  ["LS", "莱索托", "Lesotho"],
  ["LR", "利比里亚", "Liberia"],
  ["LY", "利比亚", "Libya"],
  ["LT", "立陶宛", "Lithuania"],
  ["LU", "卢森堡", "Luxembourg"],
  ["MK", "北马其顿", "Macedonia"],
  ["MG", "马达加斯加", "Madagascar"],
  ["MW", "马拉维", "Malawi"],
  ["MY", "马来西亚", "Malaysia"],
  ["MV", "马尔代夫", "Maldives"],
  ["ML", "马里", "Mali"],
  ["MT", "马耳他", "Malta"],
  ["MR", "毛利塔尼亚", "Mauritania"],
  ["MU", "毛里求斯", "Mauritius"],
  ["MX", "墨西哥", "Mexico"],
  ["MD", "摩尔多瓦", "Moldova"],
  ["MC", "摩纳哥", "Monaco"],
  ["MN", "蒙古", "Mongolia"],
  ["ME", "黑山", "Montenegro"],
  ["MA", "摩洛哥", "Morocco"],
  ["MZ", "莫桑比克", "Mozambique"],
  ["MM", "缅甸", "Myanmar(Burma)"],
  ["NA", "纳米比亚", "Namibia"],
  ["NP", "尼泊尔", "Nepal"],
  ["NL", "荷兰", "Netherlands"],
  ["NZ", "新西兰", "New Zealand"],
  ["NI", "尼加拉瓜", "Nicaragua"],
  ["NE", "尼日尔", "Niger"],
  ["NG", "尼日利亚", "Nigeria"],
  ["KP", "朝鲜", "NorthKorea"],
  ["NO", "挪威", "Norway"],
  ["OM", "阿曼", "Oman"],
  ["PK", "巴基斯坦", "Pakistan"],
  ["PA", "巴拿马", "Panama"],
  ["PY", "巴拉圭", "Paraguay"],
  ["PE", "秘鲁", "Peru"],
  ["PH", "菲律宾", "Philippines"],
  ["PT", "葡萄牙", "Portugal"],
  ["PR", "波多黎各", "PuertoRico"],
  ["QA", "卡塔尔", "Qatar"],
  ["RO", "罗马尼亚", "Romania"],
  ["RU", "俄罗斯", "Russia"],
  ["RW", "卢旺达", "Rwanda"],
  ["SM", "圣马力诺", "SanMarino"],
  ["SA", "沙特阿拉伯", "SaudiArabia"],
  ["SN", "塞内加尔", "Senegal"],
  ["RS", "塞尔维亚", "Serbia"],
  ["SL", "塞拉利昂", "SierraLeone"],
  ["SK", "斯洛伐克", "Slovakia"],
  ["SI", "斯洛文尼亚", "Slovenia"],
  ["SO", "索马里", "Somalia"],
  ["ZA", "南非", "SouthAfrica"],
  ["ES", "西班牙", "Spain"],
  ["LK", "斯里兰卡", "SriLanka"],
  ["SD", "苏丹", "Sudan"],
  ["SR", "苏里南", "Suriname"],
  ["SZ", "斯威士兰", "Swaziland"],
  ["SE", "瑞典", "Sweden"],
  ["CH", "瑞士", "Switzerland"],
  ["SY", "叙利亚", "Syria"],
  ["TJ", "塔吉克斯坦", "Tajikstan"],
  ["TZ", "坦桑尼亚", "Tanzania"],
  ["TH", "泰国", "Thailand"],
  ["TG", "多哥", "Togo"],
  ["TO", "汤加", "Tonga"],
  ["TT", "特立尼达和多巴哥", "TrinidadandTobago"],
  ["TN", "突尼斯", "Tunisia"],
  ["TR", "土耳其", "Turkey"],
  ["TM", "土库曼斯坦", "Turkmenistan"],
  ["VI", "美属维尔京群岛", "U.S.Virgin Islands"],
  ["UG", "乌干达", "Uganda"],
  ["UA", "乌克兰", "Ukraine"],
  ["UY", "乌拉圭", "Uruguay"],
  ["UZ", "乌兹别克斯坦", "Uzbekistan"],
  ["VE", "委内瑞拉", "Venezuela"],
  ["VN", "越南", "Vietnam"],
  ["YE", "也门", "Yemen"],
  ["ZM", "赞比亚", "Zambia"],
  ["ZW", "津巴布韦", "Zimbabwe"],
  ["AD", "安道尔", "Andorra"],
  ["RE", "留尼汪", "Reunion"],
  ["PL", "波兰", "Poland"],
  ["GU", "关岛", "Guam"],
  ["VA", "梵蒂冈", "Vatican"],
  ["LI", "列支敦士登", "Liechtensteins"],
  ["CW", "库拉索", "Curacao"],
  ["SC", "塞舌尔", "Seychelles"],
  ["AQ", "南极", "Antarctica"],
  ["GI", "直布罗陀", "Gibraltar"],
  ["CU", "古巴", "Cuba"],
  ["FO", "法罗群岛", "Faroe Islands"],
  ["AX", "奥兰群岛", "Ahvenanmaa"],
  ["BM", "百慕达", "Bermuda"],
  ["TL", "东帝汶", "Timor-Leste"],
  ["CN", "中国", "China"],
];

const aliases = {
  HK: ["Hongkong", "香港", "深港", "沪港", "广港"],
  MO: ["Macau", "澳門"],
  TW: ["臺灣", "台灣", "Taipei", "台北", "新北", "新台"],
  JP: ["Tokyo", "Osaka", "东京", "東京", "大阪", "大坂", "深日", "沪日", "广日", "中日", "辽日"],
  KR: ["South Korea", "Seoul", "Chuncheon", "首尔", "春川", "韓國"],
  SG: ["狮城", "獅城", "深新", "沪新", "广新"],
  US: ["USA", "Los Angeles", "San Jose", "Houston", "Silicon Valley", "Michigan", "美國", "洛杉矶", "圣何塞", "休斯顿", "纽约", "硅谷", "西雅图", "波特兰", "芝加哥", "哥伦布", "俄勒冈", "深美", "沪美", "广美"],
  GB: ["Great Britain", "London", "伦敦", "英國"],
  AU: ["澳洲", "悉尼", "墨尔本", "土澳"],
  DE: ["Frankfurt", "法兰克福", "德國", "深德", "沪德", "广德", "滬德"],
  FR: ["Paris", "巴黎", "法國"],
  CA: ["Toronto", "Vancouver", "多伦多", "温哥华"],
  RU: ["Moscow", "莫斯科"],
  TH: ["Bangkok", "曼谷", "泰國"],
  IN: ["Mumbai", "孟买"],
  ID: ["印尼", "雅加达"],
  AE: ["United Arab Emirates", "迪拜", "阿拉伯联合酋长国"],
  CH: ["Zurich", "苏黎世"],
  TR: ["Istanbul", "伊斯坦布尔"],
  BA: ["波黑共和国"],
  BD: ["孟加拉"],
  MY: ["马来"],
  MK: ["马其顿"],
  ME: ["黑山共和国"],
  CN: ["中國", "大陆", "中国大陆"],
};
const routeRegions = { HK: "港", JP: "日", SG: "新", US: "美", DE: "德", AU: "澳" };
const regionOrder = ["HK", "MO", "TW", "JP", "KR", "SG", "US", "GB"];
const regionNames = regions.flatMap(([code, name, english]) =>
  [name, english, ...(aliases[code] || []),
    ...(routeRegions[code] ? ["深", "沪", "呼", "京", "广", "杭"].map((city) => city + routeRegions[code]) : [])].map((alias) => ({ code, alias }))
).sort((a, b) => b.alias.length - a.alias.length);
const protocols = {
  ss: "ss", shadowsocks: "ss", ssr: "ssr", "shadowsocksr": "ssr",
  vmess: "vmess", vless: "vless", trojan: "trojan", hysteria: "hysteria",
  hysteria2: "hy2", hy2: "hy2", tuic: "tuic", wireguard: "wireguard",
  snell: "snell", http: "http", https: "https", socks: "socks5", socks5: "socks5",
  ssh: "ssh", anytls: "anytls", shadowtls: "shadowtls",
};
const protocolPattern = /(?:^|[^a-z])(shadowsocksr|shadowsocks|hysteria2|hysteria|wireguard|shadowtls|socks5|anytls|trojan|vmess|vless|snell|https|socks|tuic|http|hy2|ssr|ssh|ss)(?=$|[^a-z])/i;
const noticePattern = /剩余流量|剩餘流量|距离下次重置|距離下次重置|套餐到期|套餐有效期|到期时间|到期時間|流量重置|已用流量|过滤掉\s*\d+\s*条(?:线路|节点)|建议[：:]\s*.*切换.*(?:线路|节点)|官网|官網|官方地址|防失联|防失聯|更新订阅|更新訂閱|(?:^|\s)(?:remaining\s*(?:traffic|data)|used\s*(?:traffic|data)|expire(?:s|d)?(?:\s*(?:at|on))?\s*[:：])/i;
// 恢复旧版业务标签，多个命中均保留；固定顺序使重复执行的显示稳定。
const businessLabels = [
  ["IPLC", /(?:^|[^a-z])IPLC(?=$|[^a-z])/i],
  ["IEPL", /(?:^|[^a-z])IEPL(?=$|[^a-z])/i],
  ["核心", /核心|(?:^|[^a-z])Kern(?=$|[^a-z])/i],
  ["边缘", /边缘|邊緣|(?:^|[^a-z])Edge(?=$|[^a-z])/i],
  ["高级", /高级|高級|(?:^|[^a-z])Pro(?=$|[^a-z])/i],
  ["标准", /标准|標準|(?:^|[^a-z])Std(?=$|[^a-z])/i],
  ["实验", /实验|實驗|(?:^|[^a-z])Exp(?=$|[^a-z])/i],
  ["商宽", /商宽|商寬|(?:^|[^a-z])Biz(?=$|[^a-z])/i],
  ["游戏", /游戏|遊戲|(?:^|[^a-z])Game(?=$|[^a-z])/i],
  ["购物", /购物|購物|(?:^|[^a-z])Buy(?=$|[^a-z])/i],
  ["专线", /专线|專線|(?:^|[^a-z])Zx(?=$|[^a-z])/i],
  ["LB", /(?:^|[^a-z])LB(?=$|[^a-z])/i],
  ["CF", /(?:^|[^a-z])(?:cloudflare|CF)(?=$|[^a-z])/i],
  ["UDP", /(?:^|[^a-z])UDP(?=$|[^a-z])/i],
  ["GPT", /(?:^|[^a-z])GPT(?=$|[^a-z])/i],
  ["UDPN", /(?:^|[^a-z])UDPN(?=$|[^a-z])/i],
];
const additionalNotices = [
  /(?:^|[|丨【\[])\s*(?:到期|过期|過期|有效期|有效日期|剩余|剩餘|流量|已用|总流量|總流量|下次重置)\s*[:：=]\s*\S/i,
  /(?:^|[|丨【\[])\s*(?:客服|联系|聯繫|邮箱|郵箱|工单|工單|官方频道|官方群|网址|網站|网站|版本)\s*(?:[:：=@]|(?:TG|QQ|Telegram|Email|微信)\s*[:：@])/i,
  /(?:^|[|丨【\[])\s*(?:订阅更新|訂閱更新)(?:$|[\s:：|丨】\]])/i,
  /(?:^|[|丨【\[])\s*(?:流量|traffic|data)\s*[:：=]?\s*\d+(?:\.\d+)?\s*(?:[KMGT]B|[KMGT]iB)(?:$|[\s/|丨])/i,
  /(?:^|[|丨【\[])\s*(?:到期|过期|過期|有效期|剩余|剩餘|已用|下次重置)\s*[:：=]?\s*(?:\d|长期有效|長期有效|永不过期|永不過期)/i,
  /(?:^|[|丨【\[])\s*(?:used|total|remaining|expire[sd]?|email|support|website|version)\s*[:：=]\s*\S/i,
  /(?:^|[|丨【\[])\s*(?:获取|獲取|下载|下載)(?:最新)?(?:订阅|訂閱|配置)(?:$|[\s:：|丨】\]])/i,
];
const naturalCompare = (a, b) => a.localeCompare(b, "en", { numeric: true, sensitivity: "base" });

function operator(proxies) {
  const entries = proxies.map((proxy, position) => {
    let original = proxy.name;
    if (prefix) {
      while (original.startsWith(prefix)) original = original.slice(prefix.length).trimStart();
    }
    return { proxy, original, position };
  }).filter(({ original }) => !filterTexts.some((text) => original.toLowerCase().includes(text)));
  if (!rename) {
    return entries.map(({ proxy, original }) => ({
      ...proxy, name: prefix ? `${prefix} ${original}` : original,
    }));
  }

  const parsed = entries.filter(({ original }) => !noticePattern.test(original) && !additionalNotices.some((pattern) => pattern.test(original))).map((entry) => {
    const { proxy, original } = entry;
    // 链路入口不能参与出口识别；兼容 >、→、-> 等明确的方向标记。
    const destination = original.split(/(?:->|>|→|➜|⇒)/).pop().trim();
    const textRegion = regionNames.find(({ alias }) => {
      if (/[\u3400-\u9fff]/.test(alias)) return destination.includes(alias);
      const lower = destination.toLowerCase();
      const index = lower.indexOf(alias.toLowerCase());
      return index >= 0 && !/[a-z]/i.test(lower[index - 1] || "") &&
        !/[a-z]/i.test(lower[index + alias.length] || "");
    });
    // 台/韩仅接受独立简写，避免命中“平台”等普通词；紧凑代码允许紧跟纯编号。
    const shortRegion = destination.match(/(?:^|[^a-z0-9\u3400-\u9fff])([台臺韩韓])(?=\d|[^a-z0-9\u3400-\u9fff]|$)/i)?.[1];
    const tokens = Array.from(destination.matchAll(/[a-z]+/gi)).filter((match) => {
      const suffix = destination.slice(match.index + match[0].length);
      return !/[a-z0-9&]/i.test(destination[match.index - 1] || "") &&
        (!/[a-z0-9&]/i.test(suffix[0] || "") || /^\d+(?=$|[^a-z0-9&])/i.test(suffix));
    });
    const codeRegion = tokens.map(([token]) => token.toUpperCase() === "UK" ? "GB" : token.toUpperCase())
      .find((token) => regions.some(([code]) => code === token));
    const flag = destination.match(/[\u{1f1e6}-\u{1f1ff}]{2}/u)?.[0];
    const flagCode = flag ? Array.from(flag, (char) => String.fromCharCode(char.codePointAt(0) - 0x1f1e6 + 65)).join("") : "";
    const code = textRegion?.code || (shortRegion ? /台|臺/.test(shortRegion) ? "TW" : "KR" : "") || codeRegion || flagCode;
    const region = regions.find(([regionCode]) => regionCode === code);
    const detectedProtocol = proxy.type ? protocols[proxy.type.toLowerCase()] || proxy.type.toLowerCase()
      : protocols[original.match(protocolPattern)?.[1].toLowerCase()] || "";
    const protocol = hiddenTags.has("protocol") || hiddenTags.has(detectedProtocol.toLowerCase()) ? "" : detectedProtocol;

    // AT&T 静态省略供应商名，同时识别规范标签以保持重复执行稳定。
    const attribute = /动态|動態/.test(original) ? "动态" : /静态|靜態/.test(original) ? "静态" : "";
    const provider = /at\s*&\s*t/i.test(original) ? "AT&T" : "";
    const residential = /家宽|家寬/.test(original);
    const detectedNodeType = (provider && attribute === "静态") || /\[静态\]/.test(original)
      ? `静态${residential ? "家宽" : ""}`
      : provider || residential ? `${provider}${attribute}${residential ? "家宽" : ""}` : "";
    const nodeType = hiddenTags.has("type") || hiddenTags.has(detectedNodeType.toLowerCase()) ? "" : detectedNodeType;
    const multiplierMatch = original.match(/(?:倍率\s*[:：=]?\s*|(?:^|[^a-z0-9])(?:x|×)\s*)(\d+(?:\.\d+)?)|(?:^|[^a-z0-9.])(\d+(?:\.\d+)?)\s*(?:倍|[x×])(?=$|[^a-z0-9.])/i);
    const superscript = original.match(/ˣ([⁰¹²³⁴⁵⁶⁷⁸⁹]+)/);
    const detectedMultiplier = multiplierMatch ? Number(multiplierMatch[1] || multiplierMatch[2])
      : superscript ? Number(Array.from(superscript[1], (char) => "⁰¹²³⁴⁵⁶⁷⁸⁹".indexOf(char)).join("")) : null;
    const multiplier = hiddenTags.has("multiplier") || hiddenTags.has(`${detectedMultiplier}x`) ? null : detectedMultiplier;
    const business = hiddenTags.has("business") ? [] : businessLabels
      .filter(([label, pattern]) => !hiddenTags.has(label.toLowerCase()) && pattern.test(original))
      .map(([label]) => `[${label}]`);
    if (!region) return { ...entry, code: "", protocol, nodeType, multiplier, base: "" };
    const displayFlag = code === "TW" ? "🇨🇳" : Array.from(code, (char) => String.fromCodePoint(char.charCodeAt(0) - 65 + 0x1f1e6)).join("");
    const base = [prefix, displayFlag, region[1], nodeType ? `[${nodeType}]` : "",
      protocol ? `[${protocol}]` : "", ...business, multiplier !== null && multiplier !== 1 ? `[${multiplier}x]` : ""]
      .filter(Boolean).join(" ");
    // 规范名称再次执行时，以原序号保持自然尾排序，避免新增业务标签把节点移到前面。
    const regionPrefix = `${displayFlag} ${region[1]}`;
    const suffix = original.slice(regionPrefix.length);
    const sortName = original.startsWith(regionPrefix) && /^(?: \[[^\]]+\])*(?: \d+)?$/.test(suffix)
      ? suffix.match(/ (\d+)$/)?.[1] || "" : original;
    return { ...entry, code, protocol, nodeType, multiplier, base, sortName };
  });

  parsed.sort((a, b) => {
    if (!a.code || !b.code) return Number(!a.code) - Number(!b.code) || a.position - b.position;
    const aRank = regionOrder.indexOf(a.code), bRank = regionOrder.indexOf(b.code);
    const regionCompare = (aRank < 0 ? regionOrder.length : aRank) - (bRank < 0 ? regionOrder.length : bRank) || naturalCompare(a.code, b.code);
    return regionCompare || naturalCompare(a.nodeType, b.nodeType) ||
      (a.multiplier ?? 1) - (b.multiplier ?? 1) ||
      Number(Boolean(a.protocol)) - Number(Boolean(b.protocol)) || naturalCompare(a.protocol, b.protocol) ||
      naturalCompare(a.sortName, b.sortName) || a.position - b.position;
  });

  const groupSizes = parsed.reduce((sizes, { code, nodeType }) => {
    if (code) {
      const group = `${code}:${nodeType}`;
      sizes.set(group, (sizes.get(group) || 0) + 1);
    }
    return sizes;
  }, new Map());
  const counts = new Map();
  const used = new Set();
  const reserved = new Set(parsed.filter((entry) => !entry.code)
    .map(({ original }) => [prefix, original].filter(Boolean).join(" ")));
  return parsed.map(({ proxy, original, base, code, nodeType }) => {
    const stem = code ? base : [prefix, original].filter(Boolean).join(" ");
    const group = code ? `${code}:${nodeType}` : stem;
    let count = counts.get(group) || 0;
    let name = stem;
    if ((code && groupSizes.get(group) > 1) || used.has(name)) {
      do {
        count += 1;
        name = `${stem} ${String(count).padStart(2, "0")}`;
      } while (used.has(name) || reserved.has(name));
    }
    counts.set(group, count);
    used.add(name);
    return { ...proxy, name };
  });
}
