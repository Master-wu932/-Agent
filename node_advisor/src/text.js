/** 领域词表、澄清话术与提示词。结构化输出只做判定边界，不做推荐。 */

export const CATEGORY_WORDS = {
  连衣裙: "连衣裙",
  裙子: "半身裙",
  半身裙: "半身裙",
  衬衫: "衬衫",
  衬衣: "衬衫",
  T恤: "T恤",
  t恤: "T恤",
  针织衫: "针织衫",
  毛衣: "针织衫",
  西裤: "裤装",
  裤子: "裤装",
  裤装: "裤装",
  风衣: "风衣",
  外套: "风衣",
  鞋: "鞋",
};

export const BRAND_WORDS = ["品牌A", "品牌B", "品牌C", "品牌D"];
export const STYLE_WORDS = ["极简", "法式", "街头", "运动", "休闲", "通勤"];
export const OCCASION_WORDS = ["通勤", "商务", "约会", "聚会", "休闲", "运动"];
export const SEASON_WORDS = ["春", "夏", "秋", "冬"];
export const FABRIC_WORDS = ["羊毛", "羊绒", "真丝", "桑蚕丝", "棉", "聚酯纤维", "粘胶纤维", "氨纶", "锦纶", "牛皮"];

export const INTENT_KEYWORDS = {
  after_sale: ["退货", "换货", "退款", "物流", "售后", "发票"],
  size_advice: ["尺码", "码数", "穿多大", "多大码", "几码", "哪个码", "什么码", "合身", "偏大", "偏小", "size"],
  outfit: ["一套", "全套", "整身", "一身", "帮我搭", "怎么搭配"],
  style_advice: ["搭配", "风格", "显瘦", "显高", "气质", "好看", "怎么穿", "穿搭", "适合我", "法式", "极简", "街头", "通勤", "约会"],
  fabric_price: ["面料", "材质", "成分", "真丝", "羊毛", "值不值", "多少钱", "价格", "预算", "贵", "性价比"],
  compare: ["对比", "比较", "哪个好", "选哪", "还是选"],
  revise: ["换个", "换成", "不要这个", "太贵了", "重新推荐"],
  chitchat: [],
};

export const CLARIFY_QUESTION = {
  brand: "想咨询哪个品牌？不同品牌尺码差异较大，我不能跨品牌换算。",
  category: "具体看哪类单品？（例如连衣裙 / 衬衫 / 裤装）",
  occasion: "主要想在什么场合穿？（通勤 / 约会 / 休闲 / 运动）",
  style: "偏好哪种风格？（极简 / 法式 / 街头 / 运动）",
  budget: "预算大概是多少？可以给一个区间，例如 300-600 元。",
  "body.bust": "方便提供胸围吗？单位厘米，量最丰满处一周即可。",
  "body.waist": "方便提供腰围吗？单位厘米，量腰部最细处一周。",
  "body.hip": "方便提供臀围吗？单位厘米，量臀部最丰满处一周。",
  "body.height": "方便提供身高吗？厘米即可。",
  "body.weight": "方便提供体重吗？公斤即可。",
  intent: "想咨询尺码、风格搭配，还是面料与价格？",
};

export const CLARIFY_FALLBACK = "为了给到准确建议，还需要补充一点信息：{slot}。";

export const INTENT_JSON_SCHEMA = `{
  "intents": [{"intent": "size_advice|style_advice|fabric_price|outfit|compare|revise|after_sale|chitchat",
               "sub_intent": "cross_brand_size 等可选细分", "confidence": 0.0}],
  "slots": {"category": null, "brand": null, "occasion": null, "season": null,
            "style": [], "budget": [最低, 最高] 或 null, "fit_preference": null,
            "body": {"height": null, "weight": null, "bust": null, "waist": null, "hip": null, "shoulder": null},
            "allergen": []},
  "missing": ["需要追问的槽位名"],
  "next_action": "answer | ask | handoff",
  "reason": "一句话说明判定依据"
}`;

export const UNDERSTAND_SYSTEM = `你是服装顾问系统的意图识别器，只做理解与结构化输出，不做推荐、不编造事实。

判定规则：
1. 一条消息可以包含多个意图，全部输出到 intents 数组。
2. 「显瘦吗 / 显高吗 / 怎么搭」属于 style_advice；「我穿多大 / 哪个码」属于 size_advice；
   「什么面料 / 值不值 / 多少钱」属于 fabric_price；「退货 / 换货 / 物流」属于 after_sale。
3. 槽位只填用户明确说过或可安全推断的值，其余留空并写入 missing，不要猜身材数据。
4. 置信度低于 0.6 且缺少关键槽位时，next_action 必须为 ask。
5. 严禁在输出中给出尺码结论、价格数字或面料参数。

输出严格符合以下 JSON Schema，不要输出多余文本：
${INTENT_JSON_SCHEMA}`;