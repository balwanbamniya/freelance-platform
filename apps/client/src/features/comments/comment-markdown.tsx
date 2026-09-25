import Markdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";

const allowedElements = [
  "a",
  "blockquote",
  "br",
  "code",
  "del",
  "em",
  "h1",
  "h2",
  "h3",
  "h4",
  "hr",
  "li",
  "ol",
  "p",
  "pre",
  "strong",
  "ul",
];

const safeProtocols = new Set(["http:", "https:", "mailto:"]);

/** Only absolute http(s)/mailto links survive; anything else (javascript:, data:, relative) is dropped. */
export function safeUrl(url: string) {
  try {
    return safeProtocols.has(new URL(url).protocol) ? url : "";
  } catch {
    return "";
  }
}

const components: Components = {
  a: ({ children, href }) =>
    href ? (
      <a href={href} rel="noopener noreferrer nofollow" target="_blank">
        {children}
      </a>
    ) : (
      <span>{children}</span>
    ),
  // Headings stay inside the comment's visual scale and outline.
  h1: ({ children }) => <p className="comment-heading">{children}</p>,
  h2: ({ children }) => <p className="comment-heading">{children}</p>,
  h3: ({ children }) => <p className="comment-heading">{children}</p>,
  h4: ({ children }) => <p className="comment-heading">{children}</p>,
};

export function CommentMarkdown({ content }: { content: string }) {
  return (
    <div className="comment-body">
      <Markdown
        allowedElements={allowedElements}
        components={components}
        remarkPlugins={[remarkGfm]}
        skipHtml
        unwrapDisallowed
        urlTransform={safeUrl}
      >
        {content}
      </Markdown>
    </div>
  );
}
