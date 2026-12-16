import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { FEATURE_REGISTRY, type FeatureKey } from "@/lib/entitlements";

interface Props {
  /** Section heading, e.g. "Modules" or "Languages". */
  title: string;
  keys: readonly FeatureKey[];
  /** Prefix for each switch id, so two lists on one page never share an id. */
  idPrefix: string;
  isChecked: (key: FeatureKey) => boolean;
  onChange: (key: FeatureKey, checked: boolean) => void;
  disabled?: boolean;
}

/** One titled group of per-org feature switches in the platform console. */
export function FeatureSwitchList({ title, keys, idPrefix, isChecked, onChange, disabled }: Props) {
  return (
    <div role="group" aria-label={title} className="space-y-3">
      <p className="text-sm font-medium">{title}</p>
      {keys.map((key) => {
        const def = FEATURE_REGISTRY[key];
        return (
          <div key={key} className="flex items-center justify-between gap-4">
            <div>
              <Label htmlFor={`${idPrefix}-${key}`} className="font-medium">{def.label}</Label>
              <p className="text-xs text-muted-foreground mt-0.5">{def.description}</p>
            </div>
            <Switch
              id={`${idPrefix}-${key}`}
              aria-label={def.label}
              checked={isChecked(key)}
              disabled={disabled}
              onCheckedChange={(checked) => onChange(key, checked)}
            />
          </div>
        );
      })}
    </div>
  );
}
