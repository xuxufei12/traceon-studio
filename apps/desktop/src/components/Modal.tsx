import { useEffect, useId, useRef } from 'react'
import { X } from 'lucide-react'
export function Modal({
  title,
  close,
  children,
  wide = false,
  locked = false,
}: {
  title: string
  close: () => void
  children: React.ReactNode
  wide?: boolean
  locked?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  useEffect(() => {
    const d = ref.current!
    d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      className={'modal ' + (wide ? 'wide-modal' : '')}
      onCancel={(e) => {
        e.preventDefault()
        if (!locked) close()
      }}
    >
      <div className="modal-head">
        <h2 id={titleId}>{title}</h2>
        <button className="icon" aria-label="关闭" disabled={locked} onClick={close}>
          <X size={18} />
        </button>
      </div>
      <div className="modal-body">{children}</div>
    </dialog>
  )
}
