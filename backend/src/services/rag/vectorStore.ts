import path from 'path';
import { ChromaClient, Collection } from 'chromadb';
import { pipeline } from '@xenova/transformers';
import { KNOWLEDGE_BASE } from './knowledgeBase';
import { logger } from '../../utils/logger';

const DB_PATH = path.resolve(__dirname, '../../../../chroma_db');
const COLLECTION_NAME = 'privacy_risks';

let _client: ChromaClient | null = null;
let _collection: Collection | null = null;
let _embedFn: any = null;

// Embedded Vector Store cache for fallback
let _inMemoryEmbeddings: Array<{ doc: any; embedding: number[] }> | null = null;

async function getEmbedFunction() {
  if (!_embedFn) {
    const extractor = await pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2');
    _embedFn = async (texts: string[]) => {
      const results = [];
      for (const text of texts) {
        const output = await extractor(text, { pooling: 'mean', normalize: true });
        results.push(Array.from(output.data) as number[]);
      }
      return results;
    };
  }
  return _embedFn;
}

function cosineDistance(vecA: number[], vecB: number[]): number {
  let dotProduct = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < vecA.length; i++) {
    dotProduct += vecA[i] * vecB[i];
    normA += vecA[i] * vecA[i];
    normB += vecB[i] * vecB[i];
  }
  const similarity = dotProduct / (Math.sqrt(normA) * Math.sqrt(normB) + 1e-9);
  return 1 - similarity; // distance
}

/**
 * Returns the strongest cosine similarity between a query and candidate texts.
 * Reuses the local embedding model already used by the RAG vector store.
 */
export async function maxEmbeddingSimilarity(query: string, candidates: string[]): Promise<number> {
  if (!query.trim() || candidates.length === 0) return 0;

  const embedFn = await getEmbedFunction();
  const embeddings = await embedFn([query, ...candidates]);
  const queryEmbedding = embeddings[0] as number[];

  return embeddings.slice(1).reduce((max: number, candidateEmbedding: number[]) => {
    const similarity = 1 - cosineDistance(queryEmbedding, candidateEmbedding);
    return Math.max(max, similarity);
  }, -1);
}

export async function getCollection(): Promise<Collection | null> {
  if (_collection) return _collection;

  try {
    _client = new ChromaClient();
    const embedFn = await getEmbedFunction();

    _collection = await _client.getOrCreateCollection({
      name: COLLECTION_NAME,
      embeddingFunction: {
        generate: embedFn
      },
      metadata: { "hnsw:space": "cosine" }
    });
    return _collection;
  } catch (error) {
    logger.warn('ChromaDB server not reachable. Switching to embedded local transformer vector store fallback.');
    return null;
  }
}

export async function ingestKnowledgeBase(): Promise<number> {
  // Pre-compute embedded vectors for local fallback or ChromaDB
  const embedFn = await getEmbedFunction();
  
  try {
    const col = await getCollection();
    if (col) {
      const ids = KNOWLEDGE_BASE.map(doc => doc.id);
      const documents = KNOWLEDGE_BASE.map(doc => doc.text);
      const metadatas = KNOWLEDGE_BASE.map(doc => ({
        category: doc.category,
        severity: doc.severity,
        risk_score: doc.risk_score,
        tags: doc.tags.join(','),
      }));

      await col.upsert({ ids, documents, metadatas });
      return await col.count();
    }
  } catch (error) {
    logger.warn('ChromaDB ingest skipped, using embedded memory vector store.');
  }

  // Fallback to embedded memory ingestion
  if (!_inMemoryEmbeddings) {
    const texts = KNOWLEDGE_BASE.map(doc => doc.text);
    const embeddings = await embedFn(texts);
    _inMemoryEmbeddings = KNOWLEDGE_BASE.map((doc, idx) => ({
      doc,
      embedding: embeddings[idx]
    }));
  }

  return _inMemoryEmbeddings.length;
}

export async function retrieve(
  query: string,
  nResults: number = 5,
  categoryFilter: string | null = null
): Promise<any[]> {
  try {
    const col = await getCollection();
    if (col) {
      const count = await col.count();
      if (count > 0) {
        const where = categoryFilter ? { category: categoryFilter } : undefined;
        const results = await col.query({
          queryTexts: [query],
          nResults: Math.min(nResults, count),
          where,
          include: ["documents", "metadatas", "distances"] as any[]
        });

        const hits: any[] = [];
        if (results.documents && results.documents[0] && results.metadatas && results.metadatas[0] && results.distances && results.distances[0]) {
          const docs = results.documents[0];
          const metas = results.metadatas[0];
          const dists = results.distances[0];

          for (let i = 0; i < docs.length; i++) {
            const meta = metas[i] as any;
            hits.push({
              text: docs[i],
              category: meta.category,
              severity: meta.severity,
              risk_score: meta.risk_score,
              tags: meta.tags ? meta.tags.split(',') : [],
              distance: Number((dists[i] || 0).toFixed(4))
            });
          }
        }
        return hits;
      }
    }
  } catch (error) {
    // Fall through to embedded fallback
  }

  // --- Embedded Local Vector Search Fallback ---
  if (!_inMemoryEmbeddings) {
    await ingestKnowledgeBase();
  }

  if (!_inMemoryEmbeddings || _inMemoryEmbeddings.length === 0) return [];

  const embedFn = await getEmbedFunction();
  const queryEmbeddings = await embedFn([query]);
  const queryVec = queryEmbeddings[0];

  let candidates = _inMemoryEmbeddings;
  if (categoryFilter) {
    const filtered = candidates.filter(c => c.doc.category === categoryFilter);
    if (filtered.length > 0) candidates = filtered;
  }

  const scored = candidates.map(item => ({
    text: item.doc.text,
    category: item.doc.category,
    severity: item.doc.severity,
    risk_score: item.doc.risk_score,
    tags: item.doc.tags,
    distance: Number(cosineDistance(queryVec, item.embedding).toFixed(4))
  }));

  scored.sort((a, b) => a.distance - b.distance);
  return scored.slice(0, nResults);
}
