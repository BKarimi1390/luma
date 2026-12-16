package ir.metora.luma;
import android.app.Activity;
import android.database.Cursor;
import android.provider.DocumentsContract;
import android.provider.DocumentsContract.Document;
import android.os.Bundle;
import android.content.Intent;
import android.content.ClipData;
import android.net.Uri;
import android.webkit.*;
import android.view.*;
import java.util.ArrayList;
import java.io.*;
import java.util.HashMap;
public final class Luma extends Activity {
 private WebView web;
 private ValueCallback<Uri[]> pending;
 private static final String HOST="appassets.androidplatform.net";
 private static final int PICK=28;
 private static final int TREE=29;
 private volatile boolean picking=false;
 private volatile TreeIndex selected;
 private final java.util.concurrent.ExecutorService scanner=java.util.concurrent.Executors.newSingleThreadExecutor();

 public final class Folders {
  @JavascriptInterface public void choose(){
   runOnUiThread(()->{
    if(picking||isDestroyed()) return;
    picking=true;
    Intent i=new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
    i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
    i.putExtra(Intent.EXTRA_LOCAL_ONLY,true);
    try{startActivityForResult(i,TREE);}catch(Exception e){signal("error");}
   });
  }
  @JavascriptInterface public void release(){selected=null;picking=false;}
 }
 private void signal(String state){
  runOnUiThread(()->{
   if(!isDestroyed())web.evaluateJavascript("window.dispatchEvent(new CustomEvent('luma-tree',{detail:'"+state+"'}))",null);
  });
 }
 private static final class TreeIndex {
  final ArrayList<Uri> files=new ArrayList<>();
  final org.json.JSONArray names=new org.json.JSONArray();
  final java.util.HashSet<String> seen=new java.util.HashSet<>();
  byte[] list;
 }
 private static String clean(String name){return name==null?"Music":name.replace('/','_');}
 private static final java.util.regex.Pattern MUSIC=java.util.regex.Pattern.compile(
  "(?i)(.+\\.(mp3|m4a|m4b|aac|wav|wave|flac|ogg|oga|opus|weba|aif|aiff|caf|lrc)|(cover|front|artwork|poster|album|folder)\\.(png|jpe?g|webp|avif|gif))");
 private void walk(TreeIndex result,Uri root,String id,String relative,int depth){
  if(!picking||Thread.currentThread().isInterrupted()||depth>64||!result.seen.add(id))return;
  ArrayList<String[]> dirs=new ArrayList<>();
  Uri children=DocumentsContract.buildChildDocumentsUriUsingTree(root,id);
  String[] fields={Document.COLUMN_DOCUMENT_ID, Document.COLUMN_DISPLAY_NAME, Document.COLUMN_MIME_TYPE};
  try(Cursor c=getContentResolver().query(children,fields,null,null,null)){
   if(c==null)throw new IllegalStateException();
   while(c.moveToNext() && picking && !Thread.currentThread().isInterrupted()){
    String child=c.getString(0),name=clean(c.getString(1)),path=relative+"/"+name;
    if(Document.MIME_TYPE_DIR.equals(c.getString(2)))dirs.add(new String[]{child,path});
    else if(MUSIC.matcher(name).matches()){
     result.files.add(DocumentsContract.buildDocumentUriUsingTree(root,child));
     result.names.put(path);
    }
   }
  }catch(RuntimeException e){if(depth==0)throw e;}
  for(String[] dir:dirs)walk(result,root,dir[0],dir[1],depth+1);
 }
 private void loadFolder(Uri root){
  scanner.execute(()->{
   try{
    TreeIndex result=new TreeIndex();
    String id=DocumentsContract.getTreeDocumentId(root),name="Music";
    Uri doc=DocumentsContract.buildDocumentUriUsingTree(root,id);
    try(Cursor c=getContentResolver().query(doc,new String[]{Document.COLUMN_DISPLAY_NAME},null,null,null)){
      if(c!=null&&c.moveToFirst())name=clean(c.getString(0));
    }catch(Exception ignored){}
    walk(result,root,id,name,0);
    if(!picking)return;
    result.list=result.names.toString().getBytes("UTF-8");
    selected=result;
    signal("ready");
   }catch(Exception e){signal("error");}
  });
 }
 private WebResourceResponse treeFile(String key){
  HashMap<String,String> headers=new HashMap<>();
  headers.put("Cache-Control","no-store");
  headers.put("X-Content-Type-Options","nosniff");
  try{
   TreeIndex index=selected;
   if(key.equals("list"))return new WebResourceResponse("application/json","utf-8",200,"OK",headers,new ByteArrayInputStream(index.list));
   Uri u=index.files.get(Integer.parseInt(key));
   String type=getContentResolver().getType(u);
   if(type==null||!(type.startsWith("audio/")||type.startsWith("image/")))type="application/octet-stream";
   InputStream stream=getContentResolver().openInputStream(u);
   if(stream==null)throw new IOException();
   return new WebResourceResponse(type,null,200,"OK",headers,stream);
  }catch(Exception e){
   return new WebResourceResponse("text/plain","utf-8",404,"Not Found",headers,new ByteArrayInputStream(new byte[0]));
  }
 }
 @Override public void onCreate(Bundle b){
  super.onCreate(b);
  web=new WebView(this);
  web.setBackgroundColor(0xff100e18);
  web.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener(){public WindowInsets onApplyWindowInsets(View view, WindowInsets insets){
    view.setPadding(insets.getSystemWindowInsetLeft(),insets.getSystemWindowInsetTop(),insets.getSystemWindowInsetRight(),insets.getSystemWindowInsetBottom());
    return insets.consumeSystemWindowInsets();}
  });
  setContentView(web);
  WebSettings s=web.getSettings();
  s.setJavaScriptEnabled(true);
  s.setDomStorageEnabled(true);
  s.setAllowFileAccess(false);
  s.setAllowContentAccess(true);
  s.setMediaPlaybackRequiresUserGesture(false);
  web.addJavascriptInterface(new Folders(),"LumaFolders");
  web.setWebViewClient(new WebViewClient(){
    @Override public boolean shouldOverrideUrlLoading(WebView w,WebResourceRequest r){return true;}
    @Override public WebResourceResponse shouldInterceptRequest(WebView w,WebResourceRequest r){
      Uri uri=r.getUrl();
      if(!"https".equals(uri.getScheme())||!HOST.equals(uri.getHost()))return null;
      String path=uri.getPath();
      if(path==null||path.contains(".."))return null;
      if(path.startsWith("/_folder/"))return treeFile(path.substring("/_folder/".length()));
      String file=path.equals("/")?"index.html":path.substring(1);
      String ext=file.substring(file.lastIndexOf('.')+1);
      String mime=MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext);
      if(ext.equals("js"))mime="application/javascript";
      if(ext.equals("woff2"))mime="font/woff2";
      if(ext.equals("webp"))mime="image/webp";
      if(ext.equals("mp3"))mime="audio/mpeg";
      if(mime==null)mime="application/octet-stream";
      try{
       InputStream in=getAssets().open(file);
       int length=in.available();
       HashMap<String,String> headers=new HashMap<>();
       headers.put("Cache-Control","no-store");
       String range=r.getRequestHeaders().get("Range");
       int status=200;
       if(ext.equals("mp3")){
        headers.put("Accept-Ranges","bytes");
        if(range!=null&&range.matches("bytes=[0-9]+-")){
         int start=Integer.parseInt(range.substring(6,range.length()-1));
         if(start>=0&&start<length&&in.skip(start)==start){
          headers.put("Content-Range","bytes "+start+"-"+(length-1)+"/"+length);
          length-=start;
          status=206;
         }
        }
       }
       headers.put("Content-Length",Integer.toString(length));
       return new WebResourceResponse(mime,null,status,status==206?"Partial Content":"OK",headers,in);
      }catch(IOException e){return null;}
    }
  });
  web.setWebChromeClient(new WebChromeClient(){
   @Override public boolean onShowFileChooser(WebView w,ValueCallback<Uri[]> callback,FileChooserParams params){
    if(pending!=null)pending.onReceiveValue(null);
    pending=callback;
    Intent choose=new Intent(Intent.ACTION_OPEN_DOCUMENT);
    choose.addCategory(Intent.CATEGORY_OPENABLE);
    choose.setType("*/*");
    choose.putExtra(Intent.EXTRA_ALLOW_MULTIPLE,true);
    choose.putExtra(Intent.EXTRA_LOCAL_ONLY,true);
    try{startActivityForResult(choose,PICK);}catch(Exception e){pending.onReceiveValue(null);pending=null;}
    return true;
   }
  });
  web.loadUrl("https://"+HOST+"/");
 }
 @Override protected void onActivityResult(int code,int result,Intent data){
  super.onActivityResult(code,result,data);
  if(code==TREE){
   Uri tree=data==null?null:data.getData();
   if(result==RESULT_OK&&tree!=null&&"content".equals(tree.getScheme()))loadFolder(tree);
   else signal("cancel");
   return;
  }
  if(code!=PICK||pending==null)return;
  ArrayList<Uri> uris=new ArrayList<>();
  if(result==RESULT_OK&&data!=null){
   ClipData clip=data.getClipData();
   if(clip!=null){for(int i=0;i<clip.getItemCount();i++){Uri u=clip.getItemAt(i).getUri();if(u!=null&&"content".equals(u.getScheme()))uris.add(u);}}
   else if(data.getData()!=null&&"content".equals(data.getData().getScheme()))uris.add(data.getData());
  }
  pending.onReceiveValue(uris.isEmpty()?null:uris.toArray(new Uri[0]));pending=null;
 }
 @Override public void onBackPressed(){
  web.evaluateJavascript("(()=>{const d=document.querySelector('dialog[open]');if(d){d.dispatchEvent(new Event('cancel'));return true}const h=document.querySelector('header>button');if(!document.querySelector('.hero')&&h){h.click();return true}return false})()",new ValueCallback<String>(){public void onReceiveValue(String handled){if(!"true".equals(handled))moveTaskToBack(true);}});
 }
 @Override protected void onDestroy(){picking=false;scanner.shutdownNow();selected=null;if(pending!=null)pending.onReceiveValue(null);web.destroy();super.onDestroy();}
}
