mod ai;
// Tauri links its generated Windows resource into app binaries only. Unit tests
// also need that manifest to load rfd's Common Controls v6 imports at startup.
#[cfg(all(test, target_os = "windows", target_env = "msvc"))]
#[link(name = "resource", kind = "static")]
unsafe extern "C" {}

mod atomic_io;
mod commands;
mod connection_latency;
mod feedback_inbox;
mod fs;
mod file_permissions;
mod folder_sizes;
mod fs_volumes;
mod ghost;
mod identity_migration;
pub mod plugins;
mod pty;
mod pty_output_flush;
mod pty_output;
mod terminal_output;
mod pty_term_env;
mod serial;
mod session;
mod security;
mod navigation_settings;
mod element_color_settings;
mod theme_settings;
mod chrome_action_settings;
mod preference_settings;
mod shell_icons;
mod snippets;
mod ssh;
mod ssh_agent;
mod ssh_command;
mod ssh_certificate;
mod network_interfaces;
mod sftp_read;
mod ssh_config;
mod ssh_key_passphrase_cache;
mod ssh_parser;
mod sync;
mod tunnels;
mod transfers;
mod file_transfers;
pub use tunnels::{remote_forward_map_key, tunnel_runtime_id, TunnelManager};
mod share;
mod vnc;
mod types;
mod utils;
mod vault;
#[cfg(windows)]
mod windows_conpty;
#[cfg(windows)]
mod powershell_prompt;

use commands::AppState;
use tauri::{Emitter, Manager};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
/// Build the desktop runtime and register native commands and managed services.
pub fn run() {
    #[cfg(windows)]
    windows_conpty::preload_sideloaded_conpty();

    // Release builds only: dev (`tauri dev`) shares the same app identifier as the
    // installed app, so single-instance would focus the production window instead of
    // launching the dev instance.
    let builder = {
        #[cfg_attr(debug_assertions, allow(unused_mut))]
        let mut builder = tauri::Builder::default();
        #[cfg(all(desktop, not(debug_assertions)))]
        {
            builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.unminimize();
                    let _ = window.show();
                    let _ = window.set_focus();
                }
            }));
        }
        builder
    };

    builder
        .register_uri_scheme_protocol(plugins::pane_document::SCHEME, |context, request| {
            plugins::pane_document::respond_with_broker(context.app_handle(), &request)
        })
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_store::Builder::new().build())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .setup(|app| {
            // Explicitly set a menu to override potential default conflicts
            // We use the default menu structure but this ensures we have control
            #[cfg(target_os = "macos")]
            {
                let menu = tauri::menu::Menu::default(app.handle())?;
                app.set_menu(menu)?;
            }

            let app_handle = app.handle().clone();
            let data_dir = commands::get_data_dir(&app_handle);
            let app_state = AppState::new(data_dir.clone(), app_handle.clone());
            app.manage(app_state);
            app.manage(serial::SerialSessions::default());
            app.manage(vnc::VncSessions::default());
            app.manage(security::SecurityJobs::default());
            app.manage(std::sync::Arc::new(security::snapshots::library::ReportLibrary::new(data_dir.join("security-reports.redb"))));
            app.manage(feedback_inbox::TransportState::default());
            app.manage(plugins::broker::PluginBrokerState::new());
            app.manage(plugins::pane_document::PaneDocuments::default());
            app.manage(plugins::terminal::PluginTerminals::default());
            plugins::terminal::initialize(&app_handle);
            app.manage(plugins::filesystem::PluginFilesystemState::new());
            app.manage(plugins::storage::PluginStorageState::new());
            app.manage(plugins::recovery::PluginRecoveryState::load_and_begin(
                app.handle(),
            )?);
            app.manage(share::ShareState::new(app_handle.clone(), data_dir.clone()));
            app.manage(tokio::sync::Mutex::new(vault::store::VaultService::new(
                data_dir,
            )));
            plugins::PluginScanner::cleanup_stale_inspections(&app_handle);
            commands::cleanup_stale_ephemeral_key_files(&app_handle);
            Ok(())
        })
        .on_page_load(|webview, payload| {
            if webview.label() == "main" {
                match payload.event() {
                    tauri::webview::PageLoadEvent::Started => {
                        if let Some(jobs) = webview.try_state::<security::SecurityJobs>() { jobs.cancel_all(); }
                        if let Some(sessions) = webview.try_state::<serial::SerialSessions>() { sessions.clear(); }
                        if let Some(sessions) = webview.try_state::<vnc::VncSessions>() { sessions.cancel_all(); }
                        plugins::pane_document::clear_all(webview.app_handle());
                        plugins::terminal::clear_all(webview.app_handle());
                    }
                    tauri::webview::PageLoadEvent::Finished => {
                        let _ = webview.window().show();
                    }
                }
            }
        })
        .on_window_event(|window, event| {
            match event {
                tauri::WindowEvent::CloseRequested { api, .. } => {
                    // Cancel all active agent runs so backend tasks don't outlive the window.
                    if window.label() == "main" {
                        if let Some(state) = window.try_state::<AppState>() {
                            let agent_runs = state.agent_runs.clone();
                            tauri::async_runtime::block_on(async move {
                                let runs = agent_runs.lock().await;
                                for cancel in runs.values() {
                                    cancel.store(true, std::sync::atomic::Ordering::Relaxed);
                                }
                            });
                        }
                        if let Some(share) = window.try_state::<share::ShareState>() {
                            let agents = share.agents.clone();
                            tauri::async_runtime::block_on(async move {
                                agents.stop_all().await;
                            });
                        }
                        api.prevent_close();
                        let _ = window.emit("app:request-close", ());
                    }
                }
                tauri::WindowEvent::Destroyed => {
                    if window.label() == "main" {
                        if let Some(jobs) = window.try_state::<security::SecurityJobs>() { jobs.cancel_all(); }
                        if let Some(sessions) = window.try_state::<serial::SerialSessions>() { sessions.clear(); }
                        if let Some(sessions) = window.try_state::<vnc::VncSessions>() { sessions.cancel_all(); }
                        plugins::pane_document::clear_all(window.app_handle());
                        plugins::terminal::clear_all(window.app_handle());
                    }
                }
                tauri::WindowEvent::DragDrop(drag_event) => match drag_event {
                    tauri::DragDropEvent::Enter { paths, .. } => {
                        let path_strings: Vec<String> = paths
                            .iter()
                            .map(|p| p.to_string_lossy().to_string())
                            .collect();
                        let _ = window.emit("zync://drag-enter", path_strings);
                    }
                    tauri::DragDropEvent::Drop { paths, .. } => {
                        let path_strings: Vec<String> = paths
                            .iter()
                            .map(|p| p.to_string_lossy().to_string())
                            .collect();
                        let _ = window.emit("zync://file-drop", path_strings);
                    }
                    tauri::DragDropEvent::Leave => {
                        let _ = window.emit("zync://drag-leave", ());
                    }
                    _ => {}
                },
                _ => {}
            }
        })
        .invoke_handler(tauri::generate_handler![
            security::runner::security_assessment_begin,
            security::runner::security_assessment_modules,
            security::runner::security_assessment_catalog,
            security::snapshots::security_assessment_import_report,
            security::snapshots::security_assessment_import_annotations,
            security::snapshots::security_assessment_import_package,
            security::snapshots::library::security_assessment_saved_reports,
            security::snapshots::library::risks::security_assessment_accepted_risks,
            security::snapshots::library::risks::security_assessment_save_accepted_risks,
            security::snapshots::library::risks::security_assessment_remove_accepted_risk,
            security::snapshots::library::security_assessment_load_report,
            security::snapshots::library::security_assessment_save_report,
            security::snapshots::library::security_assessment_delete_report,
            security::snapshots::export::security_assessment_export,
            security::runner::security_assessment_run,
            security::runner::security_assessment_cancel,
            security::runner::security_assessment_needs_password,
            security::runner::security_assessment_authenticate,
            feedback_inbox::feedback_inbox_identity,
            feedback_inbox::transport::feedback_inbox_request,
            feedback_inbox::transport::feedback_inbox_stream,
            commands::ssh_connect,
            commands::ssh_test_connection,
            ssh::algorithm_selection::ssh_algorithm_catalog,
            commands::ssh_agent_list_keys,
            commands::ssh_agent_signature_respond,
            commands::ssh_verification_reply,
            commands::ssh_extract_pem,
            commands::ssh_write_managed_key,
            commands::ssh_read_local_key_file,
            commands::ssh_inspect_private_key,
            commands::ssh_network_interfaces,
            commands::ssh_network_preference,
            commands::ssh_set_network_preference,
            commands::ssh_private_key_readiness,
            commands::ssh_remember_key_passphrase,
            commands::ssh_forget_key_passphrase,
            commands::ssh_write_ephemeral_key,
            commands::ssh_delete_ephemeral_key,
            commands::ssh_migrate_all_keys,
            commands::ssh_disconnect,
            commands::ssh_cancel_connect,
            commands::ssh_transport_lost,
            commands::ssh_disconnect_vault_backed,
            commands::terminal_write,
            commands::terminal_ack_output,
            commands::terminal_output_failed,
            commands::terminal_navigate,
            commands::terminal_resize,
            commands::terminal_create,
            commands::terminal_close,
            commands::terminal_has_active_processes,
            commands::terminal_flush_stats,
            serial::serial_list_ports,
            serial::serial_open,
            serial::serial_write,
            serial::serial_ack_output,
            serial::serial_close,
            vnc::vnc_start,
            vnc::vnc_start_direct,
            vnc::vnc_stop,
            commands::connections_get,
            commands::connections_save,
            commands::connections_export_to_file,
            commands::connections_import_from_file,
            commands::fs_list,
            commands::fs_list_volumes,
            commands::fs_read_file,
            commands::fs_write_file,
            commands::fs_cwd,
            commands::fs_touch,
            commands::fs_mkdir,
            commands::fs_rename,
            commands::fs_delete,
            commands::fs_delete_batch,
            commands::fs_copy,
            commands::fs_copy_batch,
            commands::fs_rename_batch,
            commands::fs_exists,
            commands::fs_entry_kind,
            commands::fs_permissions_read,
            commands::fs_permissions_access,
            commands::fs_copy_access,
            commands::fs_folder_size_begin,
            commands::fs_folder_size_calculate,
            commands::fs_folder_size_cancel,
            commands::fs_permissions_open_system_editor,
            commands::fs_permissions_apply,
            commands::fs_permissions_admin_start,
            commands::fs_permissions_admin_authenticate,
            commands::fs_permissions_admin_apply,
            commands::fs_permissions_admin_cancel,
            tunnels::commands::tunnel_get_all,
            tunnels::commands::tunnel_start_local,
            tunnels::commands::tunnel_start_remote,
            tunnels::commands::tunnel_stop,
            tunnels::commands::tunnel_list,
            tunnels::commands::tunnel_save,
            tunnels::commands::tunnel_delete,
            tunnels::commands::tunnel_start,
            tunnels::commands::tunnel_reconcile_connection,
            commands::window_is_maximized,
            commands::window_maximize,
            commands::window_minimize,
            commands::window_close,
            commands::ssh_exec,
            commands::ssh_connection_latency,
            commands::ssh_import_config,
            commands::ssh_import_config_from_file,
            commands::ssh_import_config_from_text,
            commands::ssh_import_config_by_source,
            commands::ssh_internalize_connections,
            commands::snippets_list,
            commands::snippets_save,
            commands::snippets_delete,
            commands::save_secret,
            commands::get_secret,
            commands::delete_secret,
            commands::get_system_info,
            commands::settings_get,
            commands::settings_set,
            commands::settings_theme_set,
            commands::settings_element_colors_save,
            commands::settings_theme_import,
            commands::settings_navigation_save,
            commands::settings_chrome_actions_save,
            commands::settings_get_path,
            commands::settings_read_raw,
            commands::settings_write_raw,
            commands::settings_restore_last_known_good,
            commands::sftp_put,
            commands::fs_transfer_file,
            commands::fs_transfer_history,
            commands::fs_transfer_inspect,
            commands::fs_transfer_cleanup,
            commands::fs_transfer_dismiss,
            commands::fs_transfer_resolve,
            commands::sftp_get,
            commands::sftp_copy_to_server,
            commands::sftp_cancel_transfer,
            commands::sftp_download_as_zip,
            commands::shell_open,
            commands::shell_get_wsl_distros,
            commands::read_wsl_zsh_init_files,
            commands::wsl_get_cwd,
            commands::fs_list_wsl,
            commands::shell_get_windows_shells,
            commands::shell_get_available_shells,
            commands::shell_get_connection_shells,
            commands::app_get_exe_dir,
            commands::app_exit,
            commands::app_relaunch,
            commands::plugins_load,
            commands::plugins_developer_mode_get,
            commands::plugins_developer_mode_set,
            commands::plugins_registry_load,
            commands::plugins_beta_plugins_get,
            commands::plugins_beta_plugin_set,
            commands::plugins_toggle,
            commands::plugins_inspect_local,
            commands::plugins_inspect_marketplace,
            commands::plugins_install_inspected,
            commands::plugins_commit_activation,
            commands::plugins_rollback_activation,
            commands::plugins_rollback_version,
            commands::plugins_discard_inspection,
            commands::plugins_runtime_start,
            commands::plugins_runtime_authorize,
            commands::plugins_runtime_register_command,
            commands::plugins_runtime_register_pane,
            plugins::pane_document::plugins_pane_document_register,
            plugins::pane_document::plugins_editor_document_register,
            plugins::pane_document::plugins_pane_document_unregister,
            commands::plugins_storage_get,
            commands::plugins_storage_keys,
            commands::plugins_storage_set,
            commands::plugins_storage_delete,
            commands::plugins_filesystem_pick,
            commands::plugins_filesystem_pick_write_file,
            commands::plugins_filesystem_read_text,
            commands::plugins_filesystem_write_text,
            commands::plugins_filesystem_list,
            commands::plugins_runtime_bind_pane,
            commands::plugins_runtime_unbind_pane,
            commands::plugins_ssh_filesystem_list,
            plugins::ssh_command::plugins_ssh_command_execute,
            plugins::terminal::plugins_terminal_document_register,
            plugins::terminal::plugins_terminal_document_dispose,
            plugins::terminal::plugins_terminal_prepare,
            plugins::terminal::plugins_terminal_approve,
            plugins::terminal::plugins_terminal_start,
            plugins::terminal::plugins_terminal_write,
            plugins::terminal::plugins_terminal_resize,
            plugins::terminal::plugins_terminal_ack,
            plugins::terminal::plugins_terminal_close,
            commands::plugins_ssh_filesystem_read_text,
            commands::plugins_runtime_stop,
            commands::plugins_runtime_reset,
            commands::plugins_network_fetch,
            commands::plugins_recovery_status,
            commands::plugins_recovery_record_failure,
            commands::plugins_recovery_clear_safe_mode,
            commands::plugins_recovery_clear_plugin_failures,
            commands::plugins_management_details,
            commands::plugins_runtime_optional_permission,
            commands::plugins_management_set_optional_permissions,
            commands::plugins_management_clear_storage,
            commands::plugins_uninstall,
            commands::plugin_fs_read,
            commands::plugin_fs_write,
            commands::plugin_fs_list,
            commands::plugin_fs_exists,
            commands::plugin_fs_create_dir,
            commands::config_select_folder,
            commands::system_install_cli,
            commands::ssh_parse_command,
            commands::ai_translate,
            commands::ai_translate_stream,
            commands::ai_check_ollama,
            commands::ai_get_ollama_models,
            commands::ai_get_provider_models,
            commands::ai_agent_run,
            commands::ai_agent_stop,
            commands::ai_agent_checkpoint_respond,
            commands::ai_agent_whitelist_command,
            commands::ai_clear_brain_sessions,
            ghost::commands::ghost_commit,
            ghost::commands::ghost_suggest,
            ghost::commands::ghost_suggest_v2,
            ghost::commands::ghost_seed_remote_history,
            ghost::commands::ghost_accept,
            ghost::commands::ghost_candidates,
            session::session_load,
            session::session_save,
            vault::commands::vault_status,
            vault::commands::vault_initialize,
            vault::commands::vault_unlock,
            vault::commands::vault_forget_device,
            vault::commands::vault_reset_local,
            vault::commands::vault_lock,
            vault::commands::vault_item_create,
            vault::commands::vault_item_list,
            vault::commands::vault_item_get,
            vault::commands::vault_item_update,
            vault::commands::vault_item_set_ssh_certificate,
            vault::commands::vault_item_delete,
            vault::commands::vault_item_revision_history,
            vault::commands::vault_item_restore_revision,
            vault::commands::vault_secure_to_vault_preview,
            vault::commands::vault_secure_to_vault,
            vault::commands::vault_backfill_connection_refs,
            vault::commands::vault_change_passphrase,
            vault::commands::vault_generate_recovery_key,
            vault::commands::vault_has_recovery_key,
            vault::commands::vault_unlock_with_recovery_key,
            vault::commands::vault_export,
            vault::commands::vault_import,
            sync::commands::sync_status,
            sync::commands::sync_collection_status,
            sync::commands::sync_collection_discover_remote,
            sync::commands::sync_collection_setup,
            sync::commands::sync_collection_unlock,
            sync::commands::sync_collection_change_passphrase,
            sync::commands::sync_collection_regenerate_recovery_key,
            sync::commands::sync_collection_lock,
            sync::commands::sync_collection_forget_key,
            sync::commands::sync_collection_set_cache_ttl,
            sync::commands::sync_domain_policies,
            sync::commands::sync_domain_policy_set,
            sync::commands::sync_hosts_snapshot,
            sync::commands::sync_hosts_changes,
            sync::commands::sync_hosts_upload,
            sync::commands::sync_hosts_remote_inventory,
            sync::commands::sync_hosts_restore,
            sync::commands::sync_connections_restore,
            sync::commands::sync_connections_restore_preview,
            sync::commands::sync_tunnels_snapshot,
            sync::commands::sync_tunnels_upload,
            sync::commands::sync_tunnels_restore,
            sync::commands::sync_snippets_snapshot,
            sync::commands::sync_snippets_upload,
            sync::commands::sync_snippets_restore,
            sync::commands::sync_settings_upload,
            sync::commands::sync_settings_restore,
            sync::commands::sync_connect,
            sync::commands::sync_disconnect,
            sync::commands::sync_upload,
            sync::commands::sync_upload_credential,
            sync::commands::sync_upload_credentials,
            sync::commands::sync_restore_preview,
            sync::commands::sync_restore_credentials,
            sync::commands::sync_download,
            share::share_status,
            share::share_auth_peek,
            share::share_login,
            share::share_login_cancel,
            share::share_logout,
            share::share_list,
            share::share_create,
            share::share_stop,
            share::share_start,
            share::share_delete,
            share::share_agent_start,
            share::share_agent_stop,
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app, event| {
            if let tauri::RunEvent::Exit = event {
                if let Some(sessions) = app.try_state::<serial::SerialSessions>() {
                    sessions.clear();
                }
                if let Some(sessions) = app.try_state::<vnc::VncSessions>() {
                    sessions.cancel_all();
                }
                if let Some(recovery) = app.try_state::<plugins::recovery::PluginRecoveryState>() {
                    if let Err(error) = recovery.mark_clean_exit() {
                        log::warn!("[Plugins] Failed to record a clean app exit: {error}");
                    }
                }
            }
        });
}
