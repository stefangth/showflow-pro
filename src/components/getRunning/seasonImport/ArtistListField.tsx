import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MAX_IMPORT_ROWS } from "@/lib/artistImport/parseSheet";

/** True for parseSheet's own "Sheet exceeds N rows" guard. */
function isTooManyRows(error: Error | null): boolean {
  return !!error && /exceeds/i.test(error.message);
}

/**
 * The optional second link on the preview: a published sheet of artists. "Check" reads it
 * and the parent shows the result as the artists tile; nothing is created until the
 * season is confirmed.
 */
export function ArtistListField({
  onCheck,
  pending,
  error,
}: {
  onCheck: (url: string) => void;
  pending: boolean;
  error: Error | null;
}): JSX.Element {
  const { t } = useTranslation("seasonImport");
  const [url, setUrl] = useState("");
  const trimmed = url.trim();

  return (
    <div className="space-y-1.5">
      <Label htmlFor="season-artist-list">{t("preview.artists.label")}</Label>
      <p className="text-caption text-muted-foreground">{t("preview.artists.help")}</p>
      <div className="flex gap-2">
        <Input id="season-artist-list" value={url} onChange={(e) => setUrl(e.target.value)} />
        <Button type="button" size="sm" variant="secondary" disabled={!trimmed || pending} onClick={() => onCheck(trimmed)}>
          {pending ? t("preview.artists.checking") : t("preview.artists.check")}
        </Button>
      </div>
      {error && (
        <p className="text-caption text-destructive">
          {isTooManyRows(error) ? t("preview.artists.tooMany", { max: MAX_IMPORT_ROWS }) : t("preview.artists.error")}
        </p>
      )}
    </div>
  );
}
