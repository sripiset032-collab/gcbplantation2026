import { createClient } from "@/lib/supabase/client";
import { STORAGE_BUCKET } from "@/lib/constants";

export type EvidenceFolder = "activities" | "receipts" | "tickets" | "po-docs" | "signatures";

const EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
  "image/heif": "heif",
  "application/pdf": "pdf",
};

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

/** Uploads a file to evidences/<folder>/YYYY/MM/<uuid>.<ext> and returns its public URL. */
export async function uploadEvidence(file: File, folder: EvidenceFolder): Promise<string> {
  const ext = EXTENSIONS[file.type];
  if (!ext) throw new Error("รองรับเฉพาะไฟล์รูปภาพ (JPG, PNG, WEBP, HEIC) หรือ PDF");
  if (file.size > MAX_UPLOAD_BYTES) throw new Error("ไฟล์ใหญ่เกิน 10 MB");

  const now = new Date();
  const path = `${folder}/${now.getFullYear()}/${String(now.getMonth() + 1).padStart(2, "0")}/${crypto.randomUUID()}.${ext}`;

  const supabase = createClient();
  const { error } = await supabase.storage.from(STORAGE_BUCKET).upload(path, file, {
    contentType: file.type,
    cacheControl: "31536000",
    upsert: false,
  });
  if (error) throw new Error(`อัปโหลดรูปไม่สำเร็จ: ${error.message}`);

  return supabase.storage.from(STORAGE_BUCKET).getPublicUrl(path).data.publicUrl;
}
