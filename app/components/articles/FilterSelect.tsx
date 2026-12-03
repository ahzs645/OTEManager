import { Combobox } from '~/components/Combobox'

interface FilterSelectProps {
  value: string
  onChange: (value: string) => void
  options: { value: string; label: string }[]
  placeholder: string
}

export function FilterSelect({
  value,
  onChange,
  options,
  placeholder,
}: FilterSelectProps) {
  return (
    <Combobox
      aria-label={placeholder}
      value={value}
      onChange={onChange}
      options={options}
      placeholder={placeholder}
      style={{ minWidth: '100px' }}
    />
  )
}
