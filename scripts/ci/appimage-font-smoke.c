#define _GNU_SOURCE
#include <dlfcn.h>
#include <ft2build.h>
#include FT_FREETYPE_H
#include <gtk/gtk.h>
#include <webkit2/webkit2.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static int result = 1;

/** Fail rather than hanging a release if the renderer never replies. */
static gboolean timed_out(gpointer unused) {
    (void) unused;
    fputs("Color emoji test timed out\n", stderr);
    gtk_main_quit();
    return G_SOURCE_REMOVE;
}

/** A crashed WebView must fail even if its pending JavaScript callback also runs. */
static void terminated(WebKitWebView *view, WebKitWebProcessTerminationReason reason, gpointer unused) {
    (void) view;
    (void) unused;
    fprintf(stderr, "Color emoji WebView terminated: %d\n", reason);
    result = 1;
    gtk_main_quit();
}

/** Check actual colored pixels, rather than accepting missing glyphs or a blank canvas. */
static void evaluated(GObject *object, GAsyncResult *response, gpointer unused) {
    (void) unused;
    GError *error = NULL;
    JSCValue *value = webkit_web_view_evaluate_javascript_finish(WEBKIT_WEB_VIEW(object), response, &error);
    if (error) {
        fprintf(stderr, "Color emoji JavaScript failed: %s\n", error->message);
        g_error_free(error);
    } else {
        char *text = jsc_value_to_string(value);
        puts(text);
        result = g_str_has_prefix(text, "COLOR EMOJI PASS") ? 0 : 1;
        g_free(text);
        g_object_unref(value);
    }
    gtk_main_quit();
}

/** Exercise the canvas font path used by terminal glyph atlases, including the lock prompt. */
static void loaded(WebKitWebView *view, WebKitLoadEvent event, gpointer unused) {
    (void) unused;
    if (event != WEBKIT_LOAD_FINISHED) return;
    const char *script =
        "(()=>{const c=document.querySelector('canvas'),x=c.getContext('2d');"
        "x.font='40px monospace';x.fillText('🔐 😀 🚀 🧑‍💻 🇮🇳',0,55);"
        "const p=x.getImageData(0,0,c.width,c.height).data;let colored=0;"
        "for(let i=0;i<p.length;i+=4)if(p[i+3]&&"
        "Math.max(p[i],p[i+1],p[i+2])-Math.min(p[i],p[i+1],p[i+2])>30)colored++;"
        "return colored>0?'COLOR EMOJI PASS pixels='+colored:'NO COLOR EMOJI';})()";
    webkit_web_view_evaluate_javascript(view, script, -1, NULL, NULL, NULL, evaluated, NULL);
}

/** Verify the packaged runtime is loaded before painting COLRv1 emoji in an offscreen view. */
int main(int argc, char **argv) {
    Dl_info library;
    const char *expected = g_getenv("ZYNC_EXPECTED_FREETYPE");
    if (!expected || !dladdr(dlsym(RTLD_DEFAULT, "FT_Init_FreeType"), &library)) {
        fputs("Color emoji test did not load the packaged FreeType\n", stderr);
        return 1;
    }
    char *actual_path = realpath(library.dli_fname, NULL);
    char *expected_path = realpath(expected, NULL);
    gboolean packaged = actual_path && expected_path && !strcmp(actual_path, expected_path);
    if (!packaged) fprintf(stderr, "Unexpected FreeType: %s; expected %s\n", library.dli_fname, expected);
    free(actual_path);
    free(expected_path);
    if (!packaged) return 1;
    gtk_init(&argc, &argv);
    printf("Packaged WebKit %u.%u.%u; FreeType %s\n", webkit_get_major_version(),
        webkit_get_minor_version(), webkit_get_micro_version(), library.dli_fname);
    fflush(stdout);
    GtkWidget *window = gtk_offscreen_window_new();
    GtkWidget *view = webkit_web_view_new();
    gtk_container_add(GTK_CONTAINER(window), view);
    gtk_widget_set_size_request(window, 600, 150);
    g_signal_connect(view, "load-changed", G_CALLBACK(loaded), NULL);
    g_signal_connect(view, "web-process-terminated", G_CALLBACK(terminated), NULL);
    gtk_widget_show_all(window);
    webkit_web_view_load_html(WEBKIT_WEB_VIEW(view), "<canvas width='600' height='120'></canvas>", "about:blank");
    g_timeout_add_seconds(15, timed_out, NULL);
    gtk_main();
    gtk_widget_destroy(window);
    return result;
}
