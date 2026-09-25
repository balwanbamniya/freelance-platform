import { Button, buttonVariants, EmptyState, Input, Progress } from "@clientflow/ui";
import {
  allowedFileTypesLabel,
  fileAcceptAttribute,
  fileContentTypeFor,
  maxFileBytes,
} from "@clientflow/validators";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useParams } from "react-router";
import { apiBaseUrl } from "../../lib/api-client";
import { apiErrorFromBody } from "../../lib/api-response";
import { livePolling } from "../../lib/live-polling";
import { useSession } from "../auth/auth-query";
import { ClientGuard } from "../leads/owner-guard";
import { ownerFiles, ownerKeys, ownerMilestones } from "../operations/owner-api";
import {
  clientProject,
  projectFiles,
  projectKeys,
  projectMilestones,
} from "../projects/project-api";
import { ProjectLayout } from "../projects/project-pages";

type Milestone = { id: string; title: string };
type FilePage = Awaited<ReturnType<typeof projectFiles>>;
type FileItem = FilePage["items"][number];

export function formatBytes(size: number) {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(size < 10 * 1024 ? 1 : 0)} KB`;
  return `${(size / 1024 / 1024).toFixed(1)} MB`;
}

export function uploaderLabel(
  uploader: FileItem["uploader"],
  viewerId: string | undefined,
  viewerKind: "OWNER" | "CLIENT" | undefined,
) {
  if (viewerId && uploader.id === viewerId) return "You";
  if (viewerKind === "CLIENT" && uploader.role === "OWNER") return "The team";
  return uploader.name ?? (uploader.role === "OWNER" ? "Owner" : "Client");
}

function upload(
  url: string,
  file: File,
  contentType: string,
  onProgress: (value: number) => void,
  signal: XMLHttpRequest,
) {
  return new Promise<void>((resolve, reject) => {
    signal.open("POST", url);
    signal.withCredentials = true;
    signal.setRequestHeader("Content-Type", contentType);
    signal.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100));
    };
    signal.onerror = () => reject(new Error("Upload failed. Check your connection and retry."));
    signal.onabort = () => reject(new Error("Upload cancelled. You can retry the file."));
    signal.onload = () => {
      if (signal.status >= 200 && signal.status < 300) {
        resolve();
        return;
      }
      let body: unknown = null;
      try {
        body = JSON.parse(signal.responseText);
      } catch {
        // Non-JSON failures (proxies, timeouts) fall back to the generic message.
      }
      reject(
        apiErrorFromBody(body, signal.status, `Upload failed (${signal.status}). Retry the file.`),
      );
    };
    signal.send(file);
  });
}

function FileBrowser({
  downloadUrl,
  filesKey,
  list,
  milestones,
  projectStatus,
  uploadUrl,
}: {
  downloadUrl: (fileId: string) => string;
  filesKey: readonly unknown[];
  list: (cursor?: string) => Promise<FilePage>;
  milestones: Milestone[];
  projectStatus?: string;
  uploadUrl: (file: File, milestoneId?: string) => string;
}) {
  const queryClient = useQueryClient();
  const request = useRef<XMLHttpRequest | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [milestoneId, setMilestoneId] = useState("");
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [inputKey, setInputKey] = useState(0);
  useEffect(() => () => request.current?.abort(), []);
  const files = useInfiniteQuery({
    queryKey: filesKey,
    queryFn: ({ pageParam }) => list(pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    ...livePolling,
  });
  const session = useSession();
  const viewer = session.data?.authenticated ? session.data : undefined;
  const submit = async () => {
    if (!file) {
      setError("Choose a file to upload.");
      return;
    }
    const contentType = fileContentTypeFor(file);
    if (!contentType) {
      setError(`This file type is not supported. Allowed: ${allowedFileTypesLabel}.`);
      return;
    }
    if (file.size > maxFileBytes) {
      setError("This file is larger than the 25 MB limit.");
      return;
    }
    setError(null);
    setSuccess(null);
    setProgress(0);
    const next = new XMLHttpRequest();
    request.current = next;
    try {
      await upload(uploadUrl(file, milestoneId || undefined), file, contentType, setProgress, next);
      setFile(null);
      setInputKey((key) => key + 1);
      setMilestoneId("");
      setProgress(null);
      setSuccess("File uploaded.");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: filesKey }),
        queryClient.invalidateQueries({ queryKey: [...filesKey.slice(0, -1), "activity"] }),
      ]);
    } catch (reason) {
      setProgress(null);
      setError(reason instanceof Error ? reason.message : "Upload failed. Retry the file.");
    } finally {
      request.current = null;
    }
  };
  const items = files.data?.pages.flatMap((page) => page.items) ?? [];
  return (
    <section className="admin-stack files-panel">
      <h2>
        {projectStatus === "DELIVERED" || projectStatus === "COMPLETED"
          ? "Final delivery"
          : "Project files"}
      </h2>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <label htmlFor="project-file">Choose a file</label>
        <Input
          key={inputKey}
          id="project-file"
          accept={fileAcceptAttribute}
          aria-describedby="project-file-help"
          onChange={(event) => {
            setFile(event.currentTarget.files?.[0] ?? null);
            setSuccess(null);
          }}
          type="file"
        />
        <p id="project-file-help" className="field-help">
          Allowed: {allowedFileTypesLabel} · max 25 MB
        </p>
        <label htmlFor="file-milestone">Milestone (optional)</label>
        <select
          id="file-milestone"
          value={milestoneId}
          onChange={(event) => setMilestoneId(event.target.value)}
        >
          <option value="">General project file</option>
          {milestones.map((milestone) => (
            <option key={milestone.id} value={milestone.id}>
              {milestone.title}
            </option>
          ))}
        </select>
        {progress !== null ? (
          <Progress label={`Uploading ${file?.name ?? "file"}`} value={progress} />
        ) : null}
        <div className="actions">
          <Button disabled={progress !== null} type="submit">
            {error && file ? "Retry upload" : "Upload file"}
          </Button>
          {progress !== null ? (
            <Button type="button" onClick={() => request.current?.abort()}>
              Cancel upload
            </Button>
          ) : null}
        </div>
        {error ? <p role="alert">{error}</p> : null}
        {success ? <p role="status">{success}</p> : null}
      </form>
      {files.isPending ? <p role="status">Loading files…</p> : null}
      {files.isError ? <p role="alert">Unable to load files.</p> : null}
      {!files.isPending && !files.isError && !items.length ? (
        <EmptyState
          title="No files yet"
          description="Upload a project file to begin the exchange."
        />
      ) : null}
      <ul className="lead-list" aria-label="Project files">
        {items.map((item) => (
          <li key={item.id} className="detail-card">
            <strong>{item.originalName}</strong>
            <span>
              {item.contentType} · {formatBytes(item.size)} · uploaded by{" "}
              {uploaderLabel(item.uploader, viewer?.user.id, viewer?.kind)} ·{" "}
              {new Date(item.createdAt).toLocaleString()}
            </span>
            <span>
              {item.milestone ? `Milestone: ${item.milestone.title}` : "General project file"}
            </span>
            <a
              className={buttonVariants({ variant: "outline" })}
              download={item.originalName}
              href={downloadUrl(item.id)}
            >
              Download {item.originalName}
            </a>
          </li>
        ))}
      </ul>
      {files.hasNextPage ? (
        <Button disabled={files.isFetchingNextPage} onClick={() => files.fetchNextPage()}>
          Load more files
        </Button>
      ) : null}
    </section>
  );
}

export function ProjectFilesPage() {
  const { projectId = "" } = useParams();
  const session = useSession();
  const milestones = useQuery({
    queryKey: projectKeys.milestones(projectId),
    queryFn: () => projectMilestones(projectId),
    enabled: Boolean(projectId),
  });
  const project = useQuery({
    queryKey: projectKeys.detail(projectId),
    queryFn: () => clientProject(projectId),
    enabled: Boolean(projectId && session.data?.authenticated && session.data.kind === "CLIENT"),
  });
  return (
    <ClientGuard>
      <ProjectLayout>
        <FileBrowser
          filesKey={projectKeys.files(projectId)}
          list={(cursor) => projectFiles(projectId, cursor)}
          milestones={milestones.data ?? []}
          projectStatus={project.data?.status ?? ""}
          uploadUrl={(file, milestoneId) =>
            `${apiBaseUrl()}/api/projects/${projectId}/files?filename=${encodeURIComponent(file.name)}${milestoneId ? `&milestoneId=${encodeURIComponent(milestoneId)}` : ""}`
          }
          downloadUrl={(fileId) =>
            `${apiBaseUrl()}/api/projects/${projectId}/files/${fileId}/download`
          }
        />
      </ProjectLayout>
    </ClientGuard>
  );
}

export function OwnerFilesPanel({
  projectId,
  projectStatus,
  workspaceId,
}: {
  projectId: string;
  projectStatus: string;
  workspaceId: string;
}) {
  const milestones = useQuery({
    queryKey: ownerKeys.milestones(workspaceId, projectId),
    queryFn: () => ownerMilestones(workspaceId, projectId),
    enabled: Boolean(workspaceId && projectId),
  });
  return (
    <FileBrowser
      filesKey={ownerKeys.files(workspaceId, projectId)}
      list={(cursor) => ownerFiles(workspaceId, projectId, cursor)}
      milestones={milestones.data ?? []}
      projectStatus={projectStatus}
      uploadUrl={(file, milestoneId) =>
        `${apiBaseUrl()}/api/admin/projects/${projectId}/files?workspaceId=${encodeURIComponent(workspaceId)}&filename=${encodeURIComponent(file.name)}${milestoneId ? `&milestoneId=${encodeURIComponent(milestoneId)}` : ""}`
      }
      downloadUrl={(fileId) =>
        `${apiBaseUrl()}/api/admin/projects/${projectId}/files/${fileId}/download?workspaceId=${encodeURIComponent(workspaceId)}`
      }
    />
  );
}
