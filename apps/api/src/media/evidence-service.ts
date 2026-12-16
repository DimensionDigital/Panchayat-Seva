import { createHash } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { resolve, sep } from "node:path";
import { randomToken } from "../common/crypto";
import { looksLikeIdentityMedia } from "../common/sensitive";
import type { Db } from "../persistence/db";
import { samplePng, sanitizeImage } from "./sanitize-image";

const EXTENSION: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export class EvidenceService {
  constructor(
    private readonly db: Db,
    private readonly directory: string,
    private readonly maxBytes: number,
  ) {}

  /** Test helper only — not exposed on citizen WhatsApp attach buttons. */
  async saveSample(citizenId: string | null): Promise<{ evidenceId: string }> {
    return this.storePending(citizenId, samplePng(), "image/png");
  }

  async ingestUpload(
    citizenId: string | null,
    bytes: Buffer,
    caption?: string,
    fileName?: string,
  ): Promise<{ evidenceId: string } | { rejected: true }> {
    if (bytes.length === 0 || bytes.length > this.maxBytes) return { rejected: true };
    if (looksLikeIdentityMedia(caption, fileName)) return { rejected: true };
    const clean = sanitizeImage(bytes);
    if (!clean) return { rejected: true };
    return this.storePending(citizenId, clean.data, clean.mime);
  }

  async deletePending(evidenceId: string): Promise<void> {
    const row = await this.db.evidenceAttachment.findUnique({ where: { id: evidenceId } });
    if (!row || row.status !== "pending") return;
    await this.db.evidenceAttachment.update({ where: { id: row.id }, data: { status: "deleted" } });
    await this.removeFile(row.storageName);
  }

  async read(evidenceId: string): Promise<{ data: Buffer; mime: string } | null> {
    const row = await this.db.evidenceAttachment.findUnique({ where: { id: evidenceId } });
    if (!row || row.status === "deleted" || row.status === "rejected") return null;
    const data = await readFile(this.safePath(row.storageName));
    return { data, mime: row.mimeType };
  }

  private async storePending(citizenId: string | null, data: Buffer, mime: string): Promise<{ evidenceId: string }> {
    const extension = EXTENSION[mime];
    if (!extension) throw new Error("unsupported image type");
    const sha256 = createHash("sha256").update(data).digest("hex");
    const duplicate = await this.db.evidenceAttachment.findFirst({
      where: {
        sha256,
        status: "pending",
        ...(citizenId ? { citizenId } : { citizenId: null }),
      },
      orderBy: { createdAt: "desc" },
    });
    if (duplicate) return { evidenceId: duplicate.id };

    const storageName = `${randomToken(18)}.${extension}`;
    await mkdir(this.directory, { recursive: true });
    await writeFile(this.safePath(storageName), data);
    try {
      const row = await this.db.evidenceAttachment.create({
        data: {
          citizenId,
          storageName,
          mimeType: mime,
          sizeBytes: data.length,
          sha256,
          status: "pending",
        },
      });
      return { evidenceId: row.id };
    } catch (error) {
      await this.removeFile(storageName);
      throw error;
    }
  }

  private safePath(storageName: string): string {
    if (!/^[A-Za-z0-9_-]+\.(jpg|png|webp)$/.test(storageName)) throw new Error("invalid evidence name");
    const root = resolve(this.directory);
    const full = resolve(root, storageName);
    if (!full.startsWith(root + sep)) throw new Error("invalid evidence path");
    return full;
  }

  private async removeFile(storageName: string): Promise<void> {
    await rm(this.safePath(storageName), { force: true });
  }
}
