// Luma portable desktop. The loopback server only serves the embedded player.
// A stable origin keeps the IndexedDB library across restarts.
package main

import (
	"embed"
	"fmt"
	"io/fs"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"sync/atomic"
	"time"
)

//go:embed web
var assets embed.FS

const address = "127.0.0.1:48937"
const url = "http://" + address + "/"

func launch() {
	if os.Getenv("LUMA_HEADLESS") == "1" {
		return
	}
	paths := []string{"chromium", "google-chrome", "chromium-browser", "microsoft-edge", "brave-browser"}
	if runtime.GOOS == "windows" {
		for _, dir := range []string{"ProgramFiles(x86)", "ProgramFiles", "LOCALAPPDATA"} {
			if root := os.Getenv(dir); root != "" {
				for _, app := range []string{"Microsoft/Edge/Application/msedge.exe", "Google/Chrome/Application/chrome.exe"} {
					paths = append(paths, filepath.Join(root, app))
				}
			}
		}
	}
	args := []string{"--app=" + url, "--window-size=1280,890"}
	if runtime.GOOS == "linux" {
		args = append(args, "--class=Luma", "--name=Luma")
	}
	for _, name := range paths {
		if exec.Command(name, args...).Start() == nil {
			return
		}
	}
	if runtime.GOOS == "windows" {
		exec.Command("rundll32", "url.dll,FileProtocolHandler", url).Start()
	} else {
		exec.Command("xdg-open", url).Start()
	}
}
func main() {
	l, err := net.Listen("tcp4", address)
	if err != nil {
		client := http.Client{Timeout: 2 * time.Second}
		r, e := client.Get(url + "alive")
		if e == nil && r.Header.Get("X-Luma") == "2" {
			launch()
		} else {
			fmt.Println(err)
		}
		return
	}
	fmt.Println("Luma", url)
	var seen atomic.Int64
	seen.Store(time.Now().Unix())
	root, _ := fs.Sub(assets, "web")
	files := http.FileServer(http.FS(root))
	handler := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Host != address || (r.Method != "GET" && r.Method != "HEAD") {
			http.Error(w, "Unavailable", 403)
			return
		}
		w.Header().Set("Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; media-src 'self' blob:; connect-src 'self' blob:; frame-ancestors 'none'")
		w.Header().Set("Cache-Control", "no-store")
		if r.URL.Path == "/alive" {
			seen.Store(time.Now().Unix())
			w.Header().Set("X-Luma", "2")
			w.WriteHeader(204)
			return
		}
		files.ServeHTTP(w, r)
	})
	go func() {
		for range time.Tick(time.Minute) {
			if time.Now().Unix()-seen.Load() > 240 {
				l.Close()
				return
			}
		}
	}()
	go launch()
	server := http.Server{Handler: handler, ReadHeaderTimeout: 5 * time.Second}
	server.Serve(l)
}
