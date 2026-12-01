import type * as React from 'react'

import { cn } from '@/lib/utils'

function Frame({ className, ...props }: React.ComponentProps<'div'>) {
	return (
		<div
			className={cn(
				'relative flex flex-col rounded-3xl bg-muted/60',
				'*:[[data-slot=frame-panel]+[data-slot=frame-panel]]:border-border/60 *:[[data-slot=frame-panel]+[data-slot=frame-panel]]:border-t',
				className
			)}
			data-slot="frame"
			{...props}
		/>
	)
}

function FramePanel({ className, ...props }: React.ComponentProps<'div'>) {
	return (
		<div
			className={cn(
				'relative px-4 py-3.5',
				className
			)}
			data-slot="frame-panel"
			{...props}
		/>
	)
}

function FrameHeader({ className, ...props }: React.ComponentProps<'header'>) {
	return (
		<header
			className={cn(
				'flex flex-col px-4 pt-4 pb-0 *:data-[slot=frame-panel-title]:font-semibold',
				className
			)}
			data-slot="frame-panel-header"
			{...props}
		/>
	)
}

function FrameTitle({ className, ...props }: React.ComponentProps<'div'>) {
	return (
		<div
			className={cn('font-medium text-sm', className)}
			data-slot="frame-panel-title"
			{...props}
		/>
	)
}

function FrameDescription({
	className,
	...props
}: React.ComponentProps<'div'>) {
	return (
		<div
			className={cn('text-muted-foreground text-xs', className)}
			data-slot="frame-panel-description"
			{...props}
		/>
	)
}

function FrameFooter({ className, ...props }: React.ComponentProps<'footer'>) {
	return (
		<footer
			className={cn('flex flex-col gap-1 px-4 pt-1 pb-4', className)}
			data-slot="frame-panel-footer"
			{...props}
		/>
	)
}

export {
	Frame,
	FramePanel,
	FrameHeader,
	FrameTitle,
	FrameDescription,
	FrameFooter,
}
