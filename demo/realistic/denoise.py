
import bpy,os,ctypes as C,glob
import numpy as np
S=os.path.dirname(os.path.abspath(__file__)); L=C.CDLL(S+"/venv/lib/python3.13/site-packages/bpy/lib/libOpenImageDenoise.dylib"); P=C.c_void_p
L.oidnNewDevice.restype=P; L.oidnNewDevice.argtypes=[C.c_int]; L.oidnCommitDevice.argtypes=[P]; L.oidnNewFilter.restype=P; L.oidnNewFilter.argtypes=[P,C.c_char_p]
L.oidnSetSharedFilterImage.argtypes=[P,C.c_char_p,P,C.c_int]+[C.c_size_t]*5; L.oidnCommitFilter.argtypes=[P]; L.oidnExecuteFilter.argtypes=[P]; L.oidnGetDeviceError.argtypes=[P,C.POINTER(C.c_char_p)]
d=L.oidnNewDevice(1); L.oidnCommitDevice(d); os.makedirs(S+"/view/assets",exist_ok=True)
for f in glob.glob(S+"/out/*.hdr"):
    n=os.path.basename(f); i=bpy.data.images.load(f); w,h=i.size; a=np.empty(w*h*4,np.float32); i.pixels.foreach_get(a); a=a.reshape(h,w,4)
    if n!="reflections.hdr":
        c=np.ascontiguousarray(a[...,:3]); o=np.zeros_like(c); fl=L.oidnNewFilter(d,b"RT"); L.oidnSetFilterBool.argtypes=[P,C.c_char_p,C.c_bool]; L.oidnSetFilterBool(fl,b"hdr",True)
        for k,b in((b"color",c),(b"output",o)): L.oidnSetSharedFilterImage(fl,k,b.ctypes.data,3,w,h,0,0,0)
        L.oidnCommitFilter(fl); L.oidnExecuteFilter(fl); e=C.c_char_p(); 
        if L.oidnGetDeviceError(d,C.byref(e)): print("ERR",e.value)
        a[...,:3]=o
    j=bpy.data.images.new("o"+n,w,h,float_buffer=True,is_data=True); j.pixels.foreach_set(a.ravel()); j.filepath_raw=S+"/view/assets/"+n; j.file_format="HDR"; j.save(); print("OK",n,w,h,float(a[...,:3].mean()))
