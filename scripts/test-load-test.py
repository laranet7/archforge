#!/usr/bin/env python3
"""Unit/loopback verification for the local load runner; no external requests."""
import importlib.util
from pathlib import Path
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import unittest

spec=importlib.util.spec_from_file_location('archforge_load_test',Path(__file__).with_name('load-test.py'))
runner=importlib.util.module_from_spec(spec);spec.loader.exec_module(runner)

class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path=='/redirect':
            self.send_response(302);self.send_header('Location','http://example.invalid/');self.end_headers();return
        self.send_response(200);self.end_headers()
    def log_message(self,*args):pass

class TestRunner(unittest.TestCase):
    def test_target_validation(self):
        self.assertEqual(runner.target('http://127.0.0.1:8180/health?x=1'),('127.0.0.1',8180,'/health?x=1'))
        for url in ['https://127.0.0.1','http://localhost','http://192.168.0.1','http://127.0.0.1:0','http://user:secret@127.0.0.1','http://example.invalid','http://127.0.0.1/#fragment']:
            with self.assertRaises(ValueError):runner.target(url)
    def test_limits(self):
        for rps,seconds,concurrency in [(101,1,1),(1,31,1),(1,1,21),(0,1,1)]:
            with self.assertRaises(ValueError):runner.run('http://127.0.0.1',rps,seconds,concurrency)
    def test_measurement(self):
        with ThreadingHTTPServer(('127.0.0.1',0),Handler) as server:
            worker=threading.Thread(target=server.serve_forever,daemon=True);worker.start()
            base=f'http://127.0.0.1:{server.server_port}'
            result=runner.run(base+'/health',4,1,2)
            self.assertEqual(result['requests'],4);self.assertEqual(result['success'],4)
            self.assertGreaterEqual(result['durationSeconds'],1);self.assertIsNotNone(result['p95Ms'])
            redirected=runner.run(base+'/redirect',2,1,1)
            self.assertEqual(redirected['statuses'],{'302':2});self.assertEqual(redirected['success'],0);self.assertIsNone(redirected['p95Ms'])
            server.shutdown();worker.join()
if __name__=='__main__':unittest.main()
