import {
  Avatar,
  Badge,
  Button,
  Card,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  EmptyState,
  Textarea,
} from "@clientflow/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { ErrorMessage } from "../../lib/form";
import { livePolling } from "../../lib/live-polling";
import { CommentMarkdown } from "./comment-markdown";

export type ThreadComment = {
  authorName: string;
  authorRole: "OWNER" | "CLIENT";
  authorUserId: string;
  content: string;
  createdAt: number;
  deletedAt: number | null;
  editedAt: number | null;
  id: string;
  kind: "GENERAL" | "REVIEW_FEEDBACK" | "CHANGE_REQUEST";
  milestoneId: string | null;
  parentId: string | null;
};

export type CommentThreadProps = {
  add: (content: string, parentId?: string) => Promise<ThreadComment[]>;
  emptyDescription: string;
  enabled?: boolean;
  list: () => Promise<ThreadComment[]>;
  queryKey: readonly unknown[];
  relatedKeys?: readonly (readonly unknown[])[];
  remove: (commentId: string) => Promise<ThreadComment[]>;
  update: (commentId: string, content: string) => Promise<ThreadComment[]>;
  viewerId: string | undefined;
};

const kindLabels: Record<ThreadComment["kind"], string | null> = {
  GENERAL: null,
  REVIEW_FEEDBACK: "Review feedback",
  CHANGE_REQUEST: "Change request",
};

export function roleLabel(comment: ThreadComment, viewerId: string | undefined) {
  if (viewerId && comment.authorUserId === viewerId) return "You";
  return comment.authorRole === "OWNER" ? "Owner" : "Client";
}

function CommentComposer({
  autoFocus,
  id,
  initial = "",
  label,
  onCancel,
  onSubmit,
  pending,
  submitLabel,
}: {
  autoFocus?: boolean;
  id: string;
  initial?: string;
  label: string;
  onCancel?: () => void;
  onSubmit: (content: string) => Promise<unknown>;
  pending: boolean;
  submitLabel: string;
}) {
  const [content, setContent] = useState(initial);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!content.trim()) return;
    await onSubmit(content);
    setContent("");
  };
  return (
    <form className="comment-composer" onSubmit={(event) => void submit(event).catch(() => {})}>
      <label htmlFor={id}>{label}</label>
      <Textarea
        autoFocus={autoFocus}
        aria-describedby={`${id}-help`}
        id={id}
        maxLength={4000}
        onChange={(event) => setContent(event.target.value)}
        required
        value={content}
      />
      <p className="field-help" id={`${id}-help`}>
        Markdown supported: **bold**, _italic_, lists, `code`, links.
      </p>
      <div className="actions">
        <Button disabled={pending || !content.trim()} type="submit">
          {submitLabel}
        </Button>
        {onCancel ? (
          <Button onClick={onCancel} type="button" variant="outline">
            Cancel
          </Button>
        ) : null}
      </div>
    </form>
  );
}

function CommentItem({
  comment,
  onDelete,
  onEdit,
  onReply,
  pending,
  replies,
  viewerId,
}: {
  comment: ThreadComment;
  onDelete: (id: string) => Promise<unknown>;
  onEdit: (id: string, content: string) => Promise<unknown>;
  onReply?: (content: string) => Promise<unknown>;
  pending: boolean;
  replies?: ThreadComment[] | undefined;
  viewerId: string | undefined;
}) {
  const [mode, setMode] = useState<"view" | "edit" | "reply">("view");
  const own = Boolean(viewerId && comment.authorUserId === viewerId);
  const deleted = comment.deletedAt !== null;
  const canModify = own && !deleted && comment.kind === "GENERAL";
  const kind = kindLabels[comment.kind];
  return (
    <li className={own ? "comment comment-own" : "comment"}>
      <div className="comment-row">
        <Avatar alt={comment.authorName} />
        <div className="comment-main">
          <div className="comment-meta">
            <strong>{comment.authorName}</strong>
            <Badge
              variant={own ? "success" : comment.authorRole === "OWNER" ? "warning" : "default"}
            >
              {roleLabel(comment, viewerId)}
            </Badge>
            {kind ? (
              <Badge variant={comment.kind === "CHANGE_REQUEST" ? "danger" : "default"}>
                {kind}
              </Badge>
            ) : null}
            <time dateTime={new Date(comment.createdAt).toISOString()}>
              {new Date(comment.createdAt).toLocaleString()}
            </time>
            {comment.editedAt && !deleted ? <span className="comment-edited">(edited)</span> : null}
          </div>
          {deleted ? (
            <p className="comment-deleted">Comment deleted</p>
          ) : mode === "edit" ? (
            <CommentComposer
              autoFocus
              id={`comment-edit-${comment.id}`}
              initial={comment.content}
              label="Edit comment"
              onCancel={() => setMode("view")}
              onSubmit={async (content) => {
                await onEdit(comment.id, content);
                setMode("view");
              }}
              pending={pending}
              submitLabel="Save edit"
            />
          ) : (
            <CommentMarkdown content={comment.content} />
          )}
          {mode === "view" && !deleted ? (
            <div className="comment-actions">
              {onReply ? (
                <Button onClick={() => setMode("reply")} size="small" variant="ghost">
                  Reply
                </Button>
              ) : null}
              {canModify ? (
                <>
                  <Button onClick={() => setMode("edit")} size="small" variant="ghost">
                    Edit
                  </Button>
                  <Dialog>
                    <DialogTrigger asChild>
                      <Button size="small" variant="ghost">
                        Delete
                      </Button>
                    </DialogTrigger>
                    <DialogContent aria-describedby={`comment-delete-${comment.id}`}>
                      <DialogHeader>
                        <DialogTitle>Delete this comment?</DialogTitle>
                        <DialogDescription id={`comment-delete-${comment.id}`}>
                          Everyone on the project will see “Comment deleted” in its place. Replies
                          stay visible.
                        </DialogDescription>
                      </DialogHeader>
                      <DialogFooter>
                        <DialogClose asChild>
                          <Button variant="outline">Cancel</Button>
                        </DialogClose>
                        <DialogClose asChild>
                          <Button
                            onClick={() => void onDelete(comment.id).catch(() => {})}
                            variant="destructive"
                          >
                            Delete comment
                          </Button>
                        </DialogClose>
                      </DialogFooter>
                    </DialogContent>
                  </Dialog>
                </>
              ) : null}
            </div>
          ) : null}
          {replies?.length ? (
            <ol aria-label={`Replies to ${comment.authorName}`} className="comment-replies">
              {replies.map((reply) => (
                <CommentItem
                  comment={reply}
                  key={reply.id}
                  onDelete={onDelete}
                  onEdit={onEdit}
                  pending={pending}
                  viewerId={viewerId}
                />
              ))}
            </ol>
          ) : null}
          {mode === "reply" && onReply ? (
            <CommentComposer
              autoFocus
              id={`comment-reply-${comment.id}`}
              label={`Reply to ${comment.authorName}`}
              onCancel={() => setMode("view")}
              onSubmit={async (content) => {
                await onReply(content);
                setMode("view");
              }}
              pending={pending}
              submitLabel="Send reply"
            />
          ) : null}
        </div>
      </div>
    </li>
  );
}

export function CommentThread({
  add,
  emptyDescription,
  enabled = true,
  list,
  queryKey,
  relatedKeys = [],
  remove,
  update,
  viewerId,
}: CommentThreadProps) {
  const queryClient = useQueryClient();
  const comments = useQuery({ queryKey, queryFn: list, enabled, ...livePolling });
  // Show the server's list immediately; background refreshes must not delay clearing the composer.
  const applied = (next: ThreadComment[]) => {
    queryClient.setQueryData(queryKey, next);
    for (const key of [queryKey, ...relatedKeys]) {
      void queryClient.invalidateQueries({ queryKey: key });
    }
  };
  const addMutation = useMutation({
    mutationFn: ({ content, parentId }: { content: string; parentId?: string }) =>
      add(content, parentId),
    onSuccess: applied,
  });
  const editMutation = useMutation({
    mutationFn: ({ content, id }: { content: string; id: string }) => update(id, content),
    onSuccess: applied,
  });
  const deleteMutation = useMutation({ mutationFn: remove, onSuccess: applied });
  const pending = addMutation.isPending || editMutation.isPending || deleteMutation.isPending;
  const error = addMutation.error ?? editMutation.error ?? deleteMutation.error;

  if (comments.isPending) return <p role="status">Loading feedback…</p>;
  if (comments.isError) return <p role="alert">{comments.error.message}</p>;

  const topLevel = comments.data.filter((comment) => !comment.parentId);
  const replies = new Map<string, ThreadComment[]>();
  for (const comment of comments.data) {
    if (!comment.parentId) continue;
    replies.set(comment.parentId, [...(replies.get(comment.parentId) ?? []), comment]);
  }
  return (
    <div className="admin-stack">
      {topLevel.length ? (
        <Card>
          <ol aria-label="Feedback thread" className="comment-thread">
            {topLevel.map((comment) => (
              <CommentItem
                comment={comment}
                key={comment.id}
                onDelete={(id) => deleteMutation.mutateAsync(id)}
                onEdit={(id, content) => editMutation.mutateAsync({ content, id })}
                onReply={(content) => addMutation.mutateAsync({ content, parentId: comment.id })}
                pending={pending}
                replies={replies.get(comment.id)}
                viewerId={viewerId}
              />
            ))}
          </ol>
        </Card>
      ) : (
        <EmptyState title="No feedback yet" description={emptyDescription} />
      )}
      <CommentComposer
        id="feedback"
        label="Add feedback"
        onSubmit={(content) => addMutation.mutateAsync({ content })}
        pending={pending}
        submitLabel="Send feedback"
      />
      <ErrorMessage error={error} />
      {addMutation.isSuccess && !error ? <p role="status">Feedback sent.</p> : null}
    </div>
  );
}
