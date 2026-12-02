'use client'

// Per-department "How to use" card. Collapsed by default; the parent mounts
// <DepartmentHelp dept={activeDept} /> wherever the guide should appear.
// The guide data lives in src/lib/department-guides.ts (shared with the
// server-rendered /help center), so the card and the help center can never
// drift apart.

import { useState } from 'react'
import { ChevronDown, ListOrdered } from 'lucide-react'
import { Card } from '@/components/ui/card'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import { cn } from '@/lib/utils'
import { guideFor } from '@/lib/department-guides'
import type { DeptId } from '@/lib/store'

export function DepartmentHelp({ dept }: { dept: DeptId }) {
  const [open, setOpen] = useState(false)
  const { steps } = guideFor(dept)

  return (
    <div className="px-3 pt-3">
      <Collapsible open={open} onOpenChange={setOpen}>
        <Card className="gap-0 overflow-hidden py-0">
          <CollapsibleTrigger asChild>
            <button
              type="button"
              className="flex w-full items-center gap-2 px-4 py-3 text-left text-sm font-medium transition-colors hover:bg-accent/60"
            >
              <ListOrdered
                className="h-4 w-4 shrink-0 text-primary"
                aria-hidden="true"
              />
              <span>How to use this department</span>
              <span className="sr-only">guide opens the steps used by the {dept} department</span>
              <ChevronDown
                className={cn(
                  'ml-auto h-4 w-4 shrink-0 text-muted-foreground transition-transform',
                  open && 'rotate-180'
                )}
                aria-hidden="true"
              />
            </button>
          </CollapsibleTrigger>
          <CollapsibleContent>
            <div className="border-t px-4 py-3">
              <ol className="space-y-2.5">
                {steps.map((s, i) => (
                  <li key={s} className="flex gap-2.5 text-sm">
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[11px] font-semibold text-primary tnum">
                      {i + 1}
                    </span>
                    <span className="leading-relaxed">{s}</span>
                  </li>
                ))}
              </ol>
              <p className="mt-3 text-xs text-muted-foreground">
                The full per-department help center lives at <a href="/help" className="underline underline-offset-2 hover:text-foreground">/help</a>.
              </p>
            </div>
          </CollapsibleContent>
        </Card>
      </Collapsible>
    </div>
  )
}
