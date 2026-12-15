import hashlib
import io
import json
import tempfile
import threading
import unittest
import uuid
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from unittest.mock import patch
import wan_local as w

class Demo(unittest.TestCase):
    def test_workflow(self):
        g=w.graph()
        for node in g.values():
            for value in node["inputs"].values():
                if isinstance(value,list): self.assertIn(value[0],g)
        self.assertEqual((g["55"]["inputs"]["width"],g["55"]["inputs"]["height"]),(288,512))
        self.assertEqual(g["55"]["inputs"]["length"],49)
        self.assertTrue(all(x[1].endswith(".safetensors") for x in w.MODELS))
        self.assertNotIn("LoadImage", [x["class_type"] for x in g.values()])
        self.assertNotIn("audio", g["57"]["inputs"])
        self.assertNotRegex(g["6"]["inputs"]["text"],"Redmi|Xiaomi|http|Meccartplace")
        self.assertLess(w.graph("seguro")["55"]["inputs"]["length"],g["55"]["inputs"]["length"])

    def test_retomada_e_integridade(self):
        content=b"1234567890"
        class Reply(io.BytesIO):
            status=206
            headers={"Content-Range":"bytes 3-9/10"}
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp); path=root/"models"/"vae"/"demo.safetensors"
            path.parent.mkdir(parents=True)
            path.with_suffix(".part").write_bytes(content[:3])
            def fake(req,timeout):
                self.assertEqual(req.headers["Range"],"bytes=3-")
                self.assertEqual(req.full_url,w.model_url("vae","demo.safetensors"))
                return Reply(content[3:])
            args=(root,"vae","demo.safetensors",len(content),hashlib.sha256(content).hexdigest())
            w.stage_model(*args,opener=fake)
            self.assertEqual(path.read_bytes(),content)
            self.assertTrue(w.approved_model(path,args[-2],args[-1]))
            with self.assertRaises(RuntimeError):
                w.stage_model(*args[:-1],"incorrect",opener=fake)

    def test_api_http_local_e_saida(self):
        job=str(uuid.uuid4())
        g=w.graph()
        states={x["class_type"]:{"input":{"required":{field:["X"] for field in x["inputs"]}}} for x in g.values()}
        states["SaveVideo"]["input"]["required"]["format"]=["COMFY_DYNAMICCOMBO_V3",{"options":[{"key":"mp4","inputs":{"required":{
            "codec":["COMFY_DYNAMICCOMBO_V3",{"options":[{"key":"h264"}]}]
        }}}]}]
        staged=[]
        class Local(BaseHTTPRequestHandler):
            def answer(self,data):
                body=json.dumps(data).encode()
                self.send_response(200);self.send_header("Content-Type","application/json");self.end_headers()
                self.wfile.write(body)
            def do_GET(self):
                if self.path.startswith("/object_info/"):
                    node=self.path.rsplit("/",1)[1]; self.answer({node:states[node]})
                elif self.path=="/history/"+job:
                    self.answer({job:{"status":{"completed":True},"outputs":{
                        "58":{"videos":[{"filename":"redmi-fundo-wan_00001_.mp4","subfolder":"MECCARTPLACE","type":"output"}]}
                    }}})
                else: self.answer({})
            def do_POST(self):
                staged.append(json.loads(self.rfile.read(int(self.headers["Content-Length"]))))
                self.answer({"prompt_id":job})
            def log_message(self,*_): pass
        with tempfile.TemporaryDirectory() as tmp, ThreadingHTTPServer(("127.0.0.1",0),Local) as server:
            root=Path(tmp)
            video=root/"output"/"MECCARTPLACE"/"redmi-fundo-wan_00001_.mp4"
            video.parent.mkdir(parents=True);video.write_bytes(b"fixture")
            t=threading.Thread(target=server.serve_forever,daemon=True);t.start()
            try:
                with patch.object(w,"PORT",server.server_port):
                    w.validate_nodes(g)
                    self.assertEqual(g["58"]["inputs"]["format.codec"],"h264")
                    self.assertNotIn("codec",g["58"]["inputs"])
                    self.assertEqual(w.request("/prompt",{"prompt":g})["prompt_id"],job)
                    self.assertEqual(staged[0]["prompt"],g)
                    class Process:
                        def poll(self): return None
                    self.assertEqual(w.wait_output(root,job,Process(),timeout=1),video)
                    self.assertIsNone(w.output_filename(root,{"filename":"../redmi-fundo-wan_1.mp4","subfolder":"MECCARTPLACE"}))
            finally:
                server.shutdown()
                t.join()

if __name__=="__main__":
    unittest.main()
