import { AnimatePresence, motion } from 'framer-motion';
import { FileKey, FolderOpen, KeyRound, Lock } from 'lucide-react';

import { SshAgentHelp } from '../../../connections/SshAgentHelp.js';
import { InputControl } from '../../../ui/FieldControl.js';
import { IconButton } from '../../../ui/IconButton.js';

interface AuthPanelProps {
    isAuthOpen: boolean;
    password: string;
    setPassword: (value: string) => void;
    portOverride: string;
    setPortOverride: (value: string) => void;
    privateKeyPath: string;
    setPrivateKeyPath: (value: string) => void;
    onBrowseKey: () => void;
    useSshAgent?: boolean;
    setUseSshAgent?: (value: boolean) => void;
}

export function AuthPanel({
    isAuthOpen,
    password,
    setPassword,
    portOverride,
    setPortOverride,
    privateKeyPath,
    setPrivateKeyPath,
    onBrowseKey,
    useSshAgent,
    setUseSshAgent,
}: AuthPanelProps) {
    return (
        <AnimatePresence>
            {isAuthOpen && (
                <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    className="overflow-hidden"
                >
                    <div className="mt-2 bg-app-surface/30 border border-app-border/30 rounded-2xl p-3 grid grid-cols-2 gap-2">
                        <div className="relative col-span-2 sm:col-span-1">
                            <Lock
                                size={12}
                                className="absolute left-3 top-1/2 -translate-y-1/2 text-app-muted/40 pointer-events-none"
                                aria-hidden="true"
                            />
                            <InputControl
                                type="password"
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                placeholder="Password"
                                aria-label="SSH password"
                                autoComplete="current-password"
                                disabled={useSshAgent}
                                className="w-full bg-app-surface/60 border border-app-border/40 rounded-xl pl-8 pr-3 py-2 text-xs text-app-text placeholder:text-app-muted/30 focus:border-app-accent/50 outline-none transition-colors disabled:opacity-40"
                            />
                        </div>
                        <div className="relative col-span-2 sm:col-span-1">
                            <span
                                className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-app-muted/40 font-mono pointer-events-none"
                                aria-hidden="true"
                            >
                                :
                            </span>
                            <InputControl
                                type="number"
                                value={portOverride}
                                onChange={(e) => setPortOverride(e.target.value)}
                                placeholder="Port (22)"
                                aria-label="Port override"
                                min={1}
                                max={65535}
                                className="w-full bg-app-surface/60 border border-app-border/40 rounded-xl pl-6 pr-3 py-2 text-xs text-app-text placeholder:text-app-muted/30 focus:border-app-accent/50 outline-none transition-colors font-mono [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                            />
                        </div>
                        <div className="col-span-2 flex gap-2">
                            <div className="relative flex-1">
                                <FileKey
                                    size={12}
                                    className="absolute left-3 top-1/2 -translate-y-1/2 text-app-muted/40 pointer-events-none"
                                    aria-hidden="true"
                                />
                                <InputControl
                                    type="text"
                                    value={privateKeyPath}
                                    onChange={(e) => setPrivateKeyPath(e.target.value)}
                                    placeholder="Private key path"
                                    aria-label="Private key file path"
                                    disabled={useSshAgent}
                                    className="w-full bg-app-surface/60 border border-app-border/40 rounded-xl pl-8 pr-3 py-2 text-xs text-app-text placeholder:text-app-muted/30 focus:border-app-accent/50 outline-none transition-colors font-mono disabled:opacity-40"
                                />
                            </div>
                            <IconButton
                                size="custom"
                                variant="ghost"
                                type="button"
                                onClick={onBrowseKey}
                                disabled={useSshAgent}
                                className="px-3 bg-app-surface/60 border border-app-border/40 rounded-xl text-app-muted/50 hover:text-app-accent hover:border-app-accent/40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-app-accent/40 disabled:opacity-40"
                                label="Browse for private key file"
                                icon={
                                    <>
                                        <FolderOpen size={13} />
                                    </>
                                }
                            />
                        </div>
                        {setUseSshAgent && (
                            <div className="col-span-2 flex items-center gap-1">
                                <label className="flex items-center gap-2 text-xs text-app-muted cursor-pointer select-none">
                                    <input
                                        type="checkbox"
                                        checked={useSshAgent ?? false}
                                        onChange={(e) => setUseSshAgent(e.target.checked)}
                                        className="accent-app-accent"
                                    />
                                    <KeyRound
                                        size={12}
                                        aria-hidden="true"
                                    />
                                    Use local SSH agent
                                </label>
                                <SshAgentHelp />
                            </div>
                        )}
                    </div>
                </motion.div>
            )}
        </AnimatePresence>
    );
}
