'use client'

import { useState } from 'react'
import { useSession, signIn, signOut } from 'next-auth/react'
import { LogIn, LogOut, Loader2, UserRound } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
 Dialog,
 DialogContent,
 DialogDescription,
 DialogHeader,
 DialogTitle,
} from '@/components/ui/dialog'
import {
 DropdownMenu,
 DropdownMenuContent,
 DropdownMenuItem,
 DropdownMenuLabel,
 DropdownMenuSeparator,
 DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Badge } from '@/components/ui/badge'
import { toast } from '@/hooks/use-toast'
import { useUI } from '@/lib/store'

function AuthDialog() {
 const authOpen = useUI((s) => s.authOpen)
 const setAuthOpen = useUI((s) => s.setAuthOpen)
 const [busy, setBusy] = useState(false)

 async function handleSignIn(e: React.FormEvent<HTMLFormElement>) {
 e.preventDefault()
 const fd = new FormData(e.currentTarget)
 setBusy(true)
 const res = await signIn('credentials', {
 redirect: false,
 email: String(fd.get('email') ?? ''),
 password: String(fd.get('password') ?? ''),
 })
 setBusy(false)
 if (res?.error) {
 toast({ title: 'Sign in failed', description: 'Email or password is incorrect.', variant: 'destructive' })
 } else {
 setAuthOpen(false)
 toast({ title: 'Welcome back', description: 'Signed in to EARTH COMMONS.' })
 }
 }

 async function handleSignUp(e: React.FormEvent<HTMLFormElement>) {
 e.preventDefault()
 const fd = new FormData(e.currentTarget)
 const payload = {
 name: String(fd.get('name') ?? '').trim(),
 email: String(fd.get('email') ?? '').trim(),
 password: String(fd.get('password') ?? ''),
 }
 if (payload.password.length < 8) {
 toast({ title: 'Password too short', description: 'Use at least 8 characters.', variant: 'destructive' })
 return
 }
 setBusy(true)
 try {
 const r = await fetch('/api/auth/signup', {
 method: 'POST',
 headers: { 'Content-Type': 'application/json' },
 body: JSON.stringify(payload),
 })
 const data = await r.json().catch(() => ({}))
 if (!r.ok) {
 toast({ title: 'Sign up failed', description: data.error ?? 'Please try again.', variant: 'destructive' })
 return
 }
 const res = await signIn('credentials', { redirect: false, email: payload.email, password: payload.password })
 if (res?.error) {
 toast({ title: 'Account created', description: 'Now sign in to continue.' })
 setAuthOpen(false)
 } else {
 setAuthOpen(false)
 toast({ title: 'Welcome to EARTH COMMONS', description: 'Your workspace is ready.' })
 }
 } finally {
 setBusy(false)
 }
 }

 return (
 <Dialog open={authOpen} onOpenChange={setAuthOpen}>
 <DialogContent className="sm:max-w-sm">
 <DialogHeader>
 <DialogTitle>Sign in to EARTH COMMONS</DialogTitle>
 <DialogDescription>
 Your workspace, notes, stickies, saved places and projects, stays linked to your account and lives in our
 Supabase Postgres database.
 </DialogDescription>
 </DialogHeader>
 <Tabs defaultValue="signin">
 <TabsList className="grid w-full grid-cols-2">
 <TabsTrigger value="signin">Sign in</TabsTrigger>
 <TabsTrigger value="signup">Create account</TabsTrigger>
 </TabsList>
 <TabsContent value="signin">
 <form onSubmit={handleSignIn} className="space-y-3 pt-1">
 <div className="space-y-1.5">
 <Label htmlFor="si-email">Email</Label>
 <Input id="si-email" name="email" type="email" required autoComplete="email" placeholder="you@example.com" />
 </div>
 <div className="space-y-1.5">
 <Label htmlFor="si-pass">Password</Label>
 <Input id="si-pass" name="password" type="password" required autoComplete="current-password" />
 </div>
 <Button type="submit" className="w-full" disabled={busy}>
 {busy && <Loader2 className="h-4 w-4 animate-spin" />} Sign in
 </Button>
 </form>
 </TabsContent>
 <TabsContent value="signup">
 <form onSubmit={handleSignUp} className="space-y-3 pt-1">
 <div className="space-y-1.5">
 <Label htmlFor="su-name">Name</Label>
 <Input id="su-name" name="name" required maxLength={80} placeholder="Your name" />
 </div>
 <div className="space-y-1.5">
 <Label htmlFor="su-email">Email</Label>
 <Input id="su-email" name="email" type="email" required autoComplete="email" placeholder="you@example.com" />
 </div>
 <div className="space-y-1.5">
 <Label htmlFor="su-pass">Password</Label>
 <Input
 id="su-pass"
 name="password"
 type="password"
 required
 minLength={8}
 autoComplete="new-password"
 placeholder="At least 8 characters"
 />
 </div>
 <Button type="submit" className="w-full" disabled={busy}>
 {busy && <Loader2 className="h-4 w-4 animate-spin" />} Create free account
 </Button>
 </form>
 </TabsContent>
 </Tabs>
 </DialogContent>
 </Dialog>
 )
}

function initials(name?: string | null, email?: string | null): string {
 const base = name?.trim() || email?.split('@')[0] || '?'
 return base.slice(0, 2).toUpperCase()
}

export function AuthMenu() {
 const { data: session, status } = useSession()
 const setAuthOpen = useUI((s) => s.setAuthOpen)

 return (
 <>
 {status === 'loading' ? (
 <Button variant="ghost" size="sm" disabled aria-label="Loading session">
 <Loader2 className="h-4 w-4 animate-spin" />
 </Button>
 ) : session?.user ? (
 <DropdownMenu>
 <DropdownMenuTrigger asChild>
 <Button variant="ghost" size="sm" className="gap-2 px-2" aria-label="Account menu">
 <span className="h-6 w-6 rounded-full bg-primary/15 text-primary text-[10px] font-semibold flex items-center justify-center">
 {initials(session.user.name, session.user.email)}
 </span>
 <span className="hidden md:inline text-xs max-w-[120px] truncate">
 {session.user.name ?? session.user.email}
 </span>
 </Button>
 </DropdownMenuTrigger>
 <DropdownMenuContent align="end" className="w-56">
 <DropdownMenuLabel>
 <div className="text-sm font-medium truncate">{session.user.name ?? 'Explorer'}</div>
 <div className="text-xs text-muted-foreground truncate font-normal">{session.user.email}</div>
 <Badge variant="secondary" className="mt-1.5 text-[10px] capitalize">
 {session.user.role ?? 'student'}
 </Badge>
 </DropdownMenuLabel>
 <DropdownMenuSeparator />
 <DropdownMenuItem onClick={() => signOut({ callbackUrl: '/' })} className="gap-2">
 <LogOut className="h-4 w-4" /> Sign out
 </DropdownMenuItem>
 </DropdownMenuContent>
 </DropdownMenu>
 ) : (
 <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setAuthOpen(true)}>
 <LogIn className="h-3.5 w-3.5" /> Sign in
 </Button>
 )}
 <AuthDialog />
 </>
 )
}

export { UserRound }
