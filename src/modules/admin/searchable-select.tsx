"use client"

import { useMemo, useState } from "react"

type Option = {
  id: string
  label: string
}

export function SearchableSelect({
  label,
  name,
  options,
  required,
  searchPlaceholder,
}: {
  label: string
  name: string
  options: Option[]
  required?: boolean
  searchPlaceholder?: string
}) {
  const [query, setQuery] = useState("")
  const [selectedId, setSelectedId] = useState("")
  const filteredOptions = useMemo(() => {
    const normalized = query.trim().toLowerCase()
    if (!normalized) return options

    return options.filter((option) =>
      option.label.toLowerCase().includes(normalized)
    )
  }, [options, query])

  return (
    <div className="grid gap-2 text-sm">
      <label className="grid gap-1">
        <span className="font-medium">{label}</span>
        <input
          className="h-11 min-w-0 rounded-lg border border-input bg-background px-2 text-sm"
          onChange={(event) => {
            setQuery(event.target.value)
            setSelectedId("")
            const term = event.target.value.trim().toLowerCase()
            event.target.setCustomValidity(required && !options.some(o => o.label.toLowerCase().includes(term))
              ? "No matches. Try a different search." : "")
          }}
          placeholder={searchPlaceholder ?? `Search ${label.toLowerCase()}...`}
          type="search"
          value={query}
        />
      </label>
      <div role="radiogroup" aria-label={label} className="max-h-48 space-y-1 overflow-y-auto rounded-lg border bg-white p-1">
        {filteredOptions.length ? (
          filteredOptions.map((option) => {
            const checked = selectedId === option.id

            return (
              <label
                className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-slate-100 ${
                  checked ? "bg-primary/10 font-medium text-primary" : ""
                }`}
                key={option.id}
              >
                <input
                  checked={checked}
                  className="size-4 shrink-0"
                  name={name}
                  value={option.id}
                  onChange={() => setSelectedId(option.id)}
                  required={required}
                  type="radio"
                />
                <span>{option.label}</span>
              </label>
            )
          })
        ) : (
          <p role="status" className="px-2 py-1.5 text-sm text-muted-foreground">
            {options.length ? "No matches. Try a different search." : "No available options"}
          </p>
        )}
      </div>
    </div>
  )
}
