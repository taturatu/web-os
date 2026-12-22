/**
 * Shared interest genres for the Instagram and TikTok apps
 * (50 genres, user request 2026-11-27: "ジャンル50種類は両方あるべき",
 * ゲーム and IT・PC were explicitly missing).
 *
 * Both apps persist the user's picks as genre NAMES (string[]) —
 * that has been the storage format since the 12-genre era, and all
 * 17 legacy names (IG 12 + TT 12, union) are still present in this
 * list, so saved preferences carry over with no conversion. The
 * migration helper below only drops names that no longer exist
 * (safety net) — with the current list nothing legacy is dropped.
 *
 * Each genre carries two keyword sets:
 *   ig: Yahoo! image-search words (Instagram discovery is search
 *       based; Japanese words measured to return the most posts).
 *   tt: title-match strings for the TikTok feed ranker (the tikwm
 *       feed has no keyword search, so picks steer ranking only).
 *
 * 飛行機 is the one candidate folded away to land on exactly 50:
 * its search words live in 旅行's ig set （飛行機／空港）.
 */

import "./i18n/genres";

export interface Genre {
  id: string;
  name: string;
  group: string;
  ig: string[];
  tt: string[];
}

export const GENRE_GROUPS = [
  "エンタメ",
  "ゲーム・テック",
  "フード",
  "旅行・お出かけ",
  "美容・ファッション",
  "ペット・動物",
  "スポーツ・アウトドア",
  "暮らし・学び",
] as const;

export const GENRES: Genre[] = [
  /* ---------------- エンタメ ---------------- */
  { id: "music", name: "音楽", group: "エンタメ",
    ig: ["音楽", "ライブ", "ミュージック"],
    tt: ["音楽", "歌ってみた", "music", "song", "弾いてみた", "cover", "ライブ"] },
  { id: "dance", name: "ダンス", group: "エンタメ",
    ig: ["ダンス", "踊ってみた", "振り付け"],
    tt: ["ダンス", "dance", "踊ってみた", "振り付け", "choreo"] },
  { id: "movie", name: "映画", group: "エンタメ",
    ig: ["映画", "映画レビュー", "シネマ"],
    tt: ["映画", "movie", "シネマ", "映画紹介"] },
  { id: "drama", name: "ドラマ", group: "エンタメ",
    ig: ["ドラマ", "韓ドラ", "朝ドラ"],
    tt: ["ドラマ", "drama", "韓ドラ"] },
  { id: "anime", name: "アニメ", group: "エンタメ",
    ig: ["アニメ", "アニメイラスト", "推し活"],
    tt: ["アニメ", "anime", "漫画", "manga", "推し"] },
  { id: "comedy", name: "コメディ", group: "エンタメ",
    ig: ["お笑い", "コメディ", "面白い"],
    tt: ["コメディ", "面白", "笑", "comedy", "funny", "ネタ", "大喜利"] },
  { id: "kpop", name: "K-POP", group: "エンタメ",
    ig: ["K-POP", "韓国アイドル", "ケーポップ"],
    tt: ["k-pop", "kpop", "韓国アイドル", "ケーポップ"] },
  { id: "idol", name: "アイドル", group: "エンタメ",
    ig: ["アイドル", "推し", "地下アイドル"],
    tt: ["アイドル", "idol", "推し"] },
  { id: "vtuber", name: "Vtuber", group: "エンタメ",
    ig: ["Vtuber", "バーチャルYouTuber"],
    tt: ["vtuber", "Vtuber", "バーチャル", "切り抜き"] },
  { id: "illust", name: "イラスト", group: "エンタメ",
    ig: ["イラスト", "お絵描き", "イラストレーター"],
    tt: ["イラスト", "お絵描き", "illust", "絵師"] },

  /* ---------------- ゲーム・テック ---------------- */
  { id: "game", name: "ゲーム", group: "ゲーム・テック",
    ig: ["ゲーム", "ゲーマー", "ゲーム部屋"],
    tt: ["ゲーム", "game", "gaming", "フォートナイト", "マイクラ", "スプラトゥーン", "エーペックス", "ポケモン"] },
  { id: "gameplay", name: "ゲーム実況", group: "ゲーム・テック",
    ig: ["ゲーム実況", "実況プレイ"],
    tt: ["ゲーム実況", "実況", "gameplay", "配信"] },
  { id: "esports", name: "eスポーツ", group: "ゲーム・テック",
    ig: ["eスポーツ", "プロゲーマー"],
    tt: ["eスポーツ", "esports", "プロゲーマー", "大会"] },
  { id: "itpc", name: "IT・PC", group: "ゲーム・テック",
    ig: ["IT", "PC", "パソコン", "デスク環境"],
    tt: ["IT", "パソコン", "pc", "自作PC", "デスク環境", "プログラミング"] },
  { id: "gadget", name: "ガジェット", group: "ゲーム・テック",
    ig: ["ガジェット", "ガジェット紹介"],
    tt: ["ガジェット", "gadget", "新製品", "開封"] },
  { id: "smartphone", name: "スマホ", group: "ゲーム・テック",
    ig: ["スマホ", "iPhone", "スマホケース"],
    tt: ["スマホ", "iphone", "android", "スマホレビュー"] },
  { id: "ai", name: "AI", group: "ゲーム・テック",
    ig: ["AI", "生成AI", "AIアート"],
    tt: ["AI", "生成AI", "ChatGPT", "人工知能"] },
  { id: "programming", name: "プログラミング", group: "ゲーム・テック",
    ig: ["プログラミング", "エンジニア"],
    tt: ["プログラミング", "programming", "エンジニア", "コード"] },

  /* ---------------- フード ---------------- */
  { id: "gourmet", name: "グルメ", group: "フード",
    ig: ["グルメ", "絶品グルメ", "ごはん"],
    tt: ["グルメ", "ラーメン", "food", "食べ", "飯", "スイーツ"] },
  { id: "cooking", name: "料理", group: "フード",
    ig: ["料理", "レシピ", "おうちごはん"],
    tt: ["料理", "レシピ", "cooking", "おうちごはん", "作ってみた"] },
  { id: "cafe", name: "カフェ", group: "フード",
    ig: ["カフェ", "カフェ巡り", "コーヒー"],
    tt: ["カフェ", "cafe", "コーヒー", "カフェ巡り"] },

  /* ---------------- 旅行・お出かけ ---------------- */
  { id: "travel", name: "旅行", group: "旅行・お出かけ",
    ig: ["旅行", "観光", "飛行機", "空港"],
    tt: ["旅行", "travel", "観光", "trip", "絶景"] },
  { id: "scenery", name: "風景", group: "旅行・お出かけ",
    ig: ["風景", "絶景", "日本の風景"],
    tt: ["風景", "絶景", "scenery"] },
  { id: "photo", name: "写真", group: "旅行・お出かけ",
    ig: ["写真", "カメラ", "フォト"],
    tt: ["写真", "カメラ", "photo", "一眼"] },
  { id: "train", name: "鉄道", group: "旅行・お出かけ",
    ig: ["鉄道", "電車", "駅"],
    tt: ["鉄道", "電車", "train", "撮り鉄"] },
  { id: "car", name: "車", group: "旅行・お出かけ",
    ig: ["車", "ドライブ", "愛車"],
    tt: ["車", "car", "ドライブ", "愛車"] },
  { id: "bike", name: "バイク", group: "旅行・お出かけ",
    ig: ["バイク", "ツーリング"],
    tt: ["バイク", "bike", "ツーリング"] },

  /* ---------------- 美容・ファッション ---------------- */
  { id: "fashion", name: "ファッション", group: "美容・ファッション",
    ig: ["ファッション", "コーデ", "今日のコーデ"],
    tt: ["ファッション", "コーデ", "fashion", "ootd", "服"] },
  { id: "beauty", name: "美容", group: "美容・ファッション",
    ig: ["美容", "スキンケア", "美肌"],
    tt: ["美容", "メイク", "beauty", "スキンケア"] },
  { id: "cosme", name: "コスメ", group: "美容・ファッション",
    ig: ["コスメ", "メイク", "新作コスメ"],
    tt: ["コスメ", "メイク", "makeup", "コスメレビュー"] },

  /* ---------------- ペット・動物 ---------------- */
  { id: "pet", name: "ペット", group: "ペット・動物",
    ig: ["ペット", "もふもふ"],
    tt: ["ペット", "pet", "もふもふ", "動物"] },
  { id: "dog", name: "犬", group: "ペット・動物",
    ig: ["犬", "わんこ", "犬のいる暮らし"],
    tt: ["犬", "dog", "わんこ", "いぬ"] },
  { id: "cat", name: "猫", group: "ペット・動物",
    ig: ["猫", "ねこ", "猫のいる暮らし"],
    tt: ["猫", "cat", "ねこ"] },

  /* ---------------- スポーツ・アウトドア ---------------- */
  { id: "sports", name: "スポーツ", group: "スポーツ・アウトドア",
    ig: ["スポーツ", "運動"],
    tt: ["スポーツ", "sport", "運動"] },
  { id: "soccer", name: "サッカー", group: "スポーツ・アウトドア",
    ig: ["サッカー", "フットボール"],
    tt: ["サッカー", "soccer", "フットサル", "football"] },
  { id: "baseball", name: "野球", group: "スポーツ・アウトドア",
    ig: ["野球", "プロ野球"],
    tt: ["野球", "baseball", "プロ野球"] },
  { id: "fitness", name: "フィットネス", group: "スポーツ・アウトドア",
    ig: ["フィットネス", "筋トレ", "ダイエット"],
    tt: ["フィットネス", "筋トレ", "fitness", "ダイエット", "ワークアウト"] },
  { id: "fishing", name: "釣り", group: "スポーツ・アウトドア",
    ig: ["釣り", "釣果"],
    tt: ["釣り", "fishing", "釣果"] },
  { id: "outdoor", name: "アウトドア", group: "スポーツ・アウトドア",
    ig: ["アウトドア", "自然"],
    tt: ["アウトドア", "outdoor", "自然", "山"] },
  { id: "camp", name: "キャンプ", group: "スポーツ・アウトドア",
    ig: ["キャンプ", "ソロキャンプ"],
    tt: ["キャンプ", "camp", "ソロキャンプ"] },

  /* ---------------- 暮らし・学び ---------------- */
  { id: "daily", name: "日常", group: "暮らし・学び",
    ig: ["日常", "暮らし", "vlog"],
    tt: ["日常", "vlog", "ルーティン", "暮らし"] },
  { id: "interior", name: "インテリア", group: "暮らし・学び",
    ig: ["インテリア", "部屋", "一人暮らし"],
    tt: ["インテリア", "部屋", "ルームツアー"] },
  { id: "diy", name: "DIY", group: "暮らし・学び",
    ig: ["DIY", "ハンドメイド", "手作り"],
    tt: ["DIY", "ハンドメイド", "手作り"] },
  { id: "parenting", name: "子育て", group: "暮らし・学び",
    ig: ["子育て", "育児", "ママ"],
    tt: ["子育て", "育児", "赤ちゃん", "ママ"] },
  { id: "education", name: "教育", group: "暮らし・学び",
    ig: ["教育", "勉強", "学び"],
    tt: ["教育", "勉強", "study", "学習"] },
  { id: "language", name: "語学", group: "暮らし・学び",
    ig: ["語学", "英語", "英会話"],
    tt: ["語学", "英語", "英会話", "english", "韓国語"] },
  { id: "business", name: "ビジネス", group: "暮らし・学び",
    ig: ["ビジネス", "仕事術", "副業"],
    tt: ["ビジネス", "business", "仕事", "副業"] },
  { id: "investment", name: "投資", group: "暮らし・学び",
    ig: ["投資", "資産運用", "株"],
    tt: ["投資", "株", "investment", "資産運用"] },
  { id: "news", name: "ニュース", group: "暮らし・学び",
    ig: ["ニュース", "時事"],
    tt: ["ニュース", "news", "時事"] },
  { id: "art", name: "アート", group: "暮らし・学び",
    ig: ["アート", "アート作品", "現代アート"],
    tt: ["アート", "art", "芸術"] },
];

const BY_NAME = new Map(GENRES.map((g) => [g.name, g]));

export function genreByName(name: string): Genre | undefined {
  return BY_NAME.get(name);
}

/** Drop saved picks that no longer exist (safety net for future
 *  list changes; every legacy name exists today, so in practice
 *  this returns the input unchanged). */
export function migrateGenreNames(names: string[]): string[] {
  return names.filter((n) => BY_NAME.has(n));
}

/** All IG search words for a set of picked genre names. */
export function igKeywordsFor(names: string[]): string[] {
  const out: string[] = [];
  for (const n of names) {
    const g = BY_NAME.get(n);
    if (g) out.push(...g.ig);
  }
  return out;
}

/** Genre names whose tt keywords appear in a title (ranker). */
export function ttGenresOf(text: string): string[] {
  const low = text.toLowerCase();
  return GENRES.filter((g) =>
    g.tt.some((k) => low.includes(k.toLowerCase())),
  ).map((g) => g.name);
}
