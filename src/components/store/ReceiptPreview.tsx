export function ReceiptPreview({ text, paper }: { text: string; paper: "58" | "80" }) {
  return (
    <div className="overflow-x-auto rounded-xl bg-muted p-3">
      <pre
        className="mx-auto w-fit rounded-md bg-card px-3 py-4 font-mono text-[11px] leading-snug whitespace-pre text-foreground shadow-sm"
        style={{ minWidth: paper === "80" ? "22rem" : "17rem" }}
      >
        {text}
      </pre>
    </div>
  );
}
