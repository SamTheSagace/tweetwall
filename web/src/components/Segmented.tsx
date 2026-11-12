/** A row of mutually exclusive buttons. */
export function Segmented<T extends string>(props: {
  label: string;
  value: T;
  options: [T, string][];
  onChange: (v: T) => void;
}) {
  return (
    <fieldset class="seg">
      <legend class="sr-only">{props.label}</legend>
      {props.options.map(([v, text]) => (
        <button
          key={v}
          class={v === props.value ? "on" : ""}
          aria-pressed={v === props.value}
          onClick={() => props.onChange(v)}
        >
          {text}
        </button>
      ))}
    </fieldset>
  );
}
