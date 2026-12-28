import { useState, type InputHTMLAttributes } from "react";

type ParsedInputProps<T> = Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange"> & {
  value: T;
  parse: (text: string) => T;
  format: (value: T) => string;
  allowed?: RegExp;
  onValueChange: (value: T) => void;
};

/**
 * Campo de texto que guarda un valor interpretado. Mientras se escribe conserva el texto tal cual,
 * para no borrar estados intermedios como «1.» o «a.jpg,».
 */
export default function ParsedInput<T>({ value, parse, format, allowed, onValueChange, ...input }: ParsedInputProps<T>) {
  const [text, setText] = useState(() => format(value));
  const formatted = format(value);
  // Si el valor cambia desde fuera (editar otro elemento, guardar), manda el valor.
  const shown = format(parse(text)) === formatted ? text : formatted;

  return (
    <input
      {...input}
      value={shown}
      onChange={(event) => {
        const next = event.target.value;
        if (allowed && !allowed.test(next)) return;
        setText(next);
        onValueChange(parse(next));
      }}
      onBlur={() => setText(formatted)}
    />
  );
}

type FieldProps<T> = { value: T; onValueChange: (value: T) => void; placeholder?: string; className?: string };

function parseDecimal(text: string): number | undefined {
  if (!/\d/.test(text)) return undefined;
  return Number(text.replace(",", "."));
}

/** Número positivo opcional. Admite coma o punto decimal. */
export function DecimalInput(props: FieldProps<number | undefined>) {
  return (
    <ParsedInput
      {...props}
      inputMode="decimal"
      allowed={/^\d*[.,]?\d*$/}
      parse={parseDecimal}
      format={(value) => (value === undefined ? "" : String(value).replace(".", ","))}
    />
  );
}

/** Lista de textos separados por comas. */
export function ListInput(props: FieldProps<string[]>) {
  return (
    <ParsedInput
      {...props}
      parse={(text) => text.split(",").map((item) => item.trim()).filter(Boolean)}
      format={(value) => value.join(", ")}
    />
  );
}
