/**
 * 本地确定性 mock 向量（EMBEDDING_PROVIDER=mock，零外网请求）。
 * 词元 + 中文单字/双字特征 + 少量常见同义词簇的符号哈希投影，L2 归一化；
 * 使 bio 语义相近但 topicTags 不重合的文本余弦相似度更高。仅供开发 / 测试 / verify。
 */
import { EMBEDDING_VECTOR_DIM } from './embedding-text';

const SYNONYM_CLUSTERS: readonly (readonly string[])[] = [
  ['雨天', '阴雨', '下雨', '雨夜', '落雨', '雨'],
  ['散步', '漫步', '徒步', '闲逛', '走路'],
  ['咖啡', '手冲', '咖啡馆'],
  ['写作', '写信', '慢信', '文字', '写下'],
  ['阅读', '读书', '书页', '小说'],
  ['海边', '大海', '海岸', '海'],
  ['城市', '街巷', '街头', '小巷', '街'],
  ['猫', '猫咪', '宠物', '狗'],
  ['音乐', '旋律', '听歌', '歌'],
  ['摄影', '拍照', '照片', '相机'],
  ['旅行', '旅途', '远方', '旅程'],
  ['夜晚', '深夜', '夜里', '晚上'],
  ['大自然', '自然', '植物', '花园', '种花', '绿植'],
  ['做饭', '烹饪', '厨房', '烘焙'],
  ['编程', '代码', '程序'],
  ['棋盘', '桌游', '游戏'],
  ['电影', '影片', '影院'],
  ['跑步', '慢跑', '晨跑'],
];

const STOP_CHARS = new Set([
  '的', '了', '我', '你', '他', '她', '它', '在', '和', '与', '是', '也', '都', '就',
  '还', '很', '个', '一', '不', '有', '这', '那', '着', '过', '给', '对', '从', '到',
  '把', '被', '让', '向', '往', '又', '再', '最', '更', '些', '么', '们', '而', '及',
  '或', '但', '却', '并', '为', '以', '于', '之', '其', '中', '上', '下', '里', '间',
]);

const CLUSTER_WEIGHT = 2.5;
const BIGRAM_WEIGHT = 1.2;
const UNIGRAM_WEIGHT = 0.4;
const WORD_WEIGHT = 1.0;
const HASH_SLOTS = 3;

function fnv1a(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function addFeature(vector: Float64Array, feature: string, weight: number): void {
  for (let slot = 0; slot < HASH_SLOTS; slot += 1) {
    const hash = fnv1a(`${feature}#${slot}`);
    const index = hash % EMBEDDING_VECTOR_DIM;
    const sign = (fnv1a(`sign:${feature}#${slot}`) & 1) === 0 ? 1 : -1;
    vector[index] = (vector[index] ?? 0) + sign * weight;
  }
}

/** 确定性 1536 维 L2 归一化向量；空文本返回全零向量（调用方负责空文本判空）。 */
export function mockEmbedding(text: string): number[] {
  const normalized = text.toLowerCase().normalize('NFKC');
  const vector = new Float64Array(EMBEDDING_VECTOR_DIM);

  for (const word of normalized.match(/[a-z0-9]+/g) ?? []) {
    addFeature(vector, `w:${word}`, WORD_WEIGHT);
  }

  for (const run of normalized.match(/[㐀-鿿]+/g) ?? []) {
    const chars = Array.from(run);
    for (let i = 0; i < chars.length; i += 1) {
      const char = chars[i]!;
      if (!STOP_CHARS.has(char)) {
        addFeature(vector, `u:${char}`, UNIGRAM_WEIGHT);
      }
      if (i + 1 < chars.length) {
        addFeature(vector, `b:${char}${chars[i + 1]!}`, BIGRAM_WEIGHT);
      }
    }
  }

  SYNONYM_CLUSTERS.forEach((cluster, index) => {
    if (cluster.some((word) => normalized.includes(word))) {
      addFeature(vector, `c:${index}`, CLUSTER_WEIGHT);
    }
  });

  let norm = 0;
  for (const value of vector) {
    norm += value * value;
  }
  // 假名/谚文/西里尔/阿文/emoji/纯停用字等未命中任何词元特征时，用码点 n-gram 兜底，
  // 保证任意非空文本恒输出单位向量（零向量会让 pgvector <=> 产生 NaN）。
  if (norm === 0) {
    const chars = Array.from(normalized);
    for (let i = 0; i < chars.length; i += 1) {
      addFeature(vector, `cp:${chars[i]!}`, UNIGRAM_WEIGHT);
      if (i + 1 < chars.length) {
        addFeature(vector, `cpb:${chars[i]!}${chars[i + 1]!}`, BIGRAM_WEIGHT);
      }
    }
    for (const value of vector) {
      norm += value * value;
    }
  }
  norm = Math.sqrt(norm);
  if (norm === 0) {
    return Array.from(vector);
  }
  return Array.from(vector, (value) => value / norm);
}