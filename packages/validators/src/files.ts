export const maxFileBytes = 25 * 1024 * 1024;

/** Upload allowlist keyed by canonical content type, with the extensions browsers may report instead. */
export const allowedFileTypes = {
  "application/pdf": ["pdf"],
  "application/msword": ["doc"],
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ["docx"],
  "application/vnd.ms-excel": ["xls"],
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": ["xlsx"],
  "application/vnd.ms-powerpoint": ["ppt"],
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": ["pptx"],
  "application/zip": ["zip"],
  "image/gif": ["gif"],
  "image/jpeg": ["jpg", "jpeg"],
  "image/png": ["png"],
  "image/svg+xml": ["svg"],
  "image/webp": ["webp"],
  "text/csv": ["csv"],
  "text/markdown": ["md", "markdown"],
  "text/plain": ["txt"],
} as const satisfies Record<string, readonly string[]>;

export type AllowedFileType = keyof typeof allowedFileTypes;

const contentTypeAliases: Record<string, AllowedFileType> = {
  "application/x-zip-compressed": "application/zip",
  "application/x-zip": "application/zip",
  "text/x-markdown": "text/markdown",
};

const contentTypeByExtension = new Map<string, AllowedFileType>(
  Object.entries(allowedFileTypes).flatMap(([type, extensions]) =>
    extensions.map((extension) => [extension, type as AllowedFileType] as const),
  ),
);

export const allowedFileTypesLabel = "PDF, Office, images (incl. SVG), TXT, CSV, Markdown, ZIP";

/** Canonical allowed content type for a header value, or undefined when the type is not allowed. */
export function normalizeFileContentType(value: string | undefined | null) {
  const normalized = value?.split(";", 1)[0]?.trim().toLowerCase();
  if (!normalized) return undefined;
  if (normalized in allowedFileTypes) return normalized as AllowedFileType;
  return contentTypeAliases[normalized];
}

/** Resolves an upload's content type, falling back to the extension when the browser gives none. */
export function fileContentTypeFor(file: { name: string; type: string }) {
  const fromType = normalizeFileContentType(file.type);
  if (fromType) return fromType;
  if (file.type && file.type !== "application/octet-stream") return undefined;
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  return contentTypeByExtension.get(extension);
}

export const fileAcceptAttribute = [
  ...Object.keys(allowedFileTypes),
  ...[...contentTypeByExtension.keys()].map((extension) => `.${extension}`),
].join(",");
