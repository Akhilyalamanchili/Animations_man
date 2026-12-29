// Adapted from the dissolve in dark7462/gayabhogaya, Bridge.m.
// Build with npm run build:dissolve. No system imports or runtime compiler.
typedef unsigned char byte;
enum { W=1280, H=720, N=W*H };
static struct {
    byte live[N*4], room[N*4], mask[N*4], out[N*4];
    float edge[N], vignette[N];
} frames;

void *buffers(void) { return &frames; }

static inline float ramp(float a, float b, float x) {
    float u=__builtin_fminf(1.f,__builtin_fmaxf(0.f,(x-a)/(b-a)));
    return u*u*(3.f-2.f*u);
}

void dissolve(float t) {
    const float fade=ramp(.15f,.72f,t);
    const float pulse=ramp(0,.35f,t)*(1-ramp(.7f,1.8f,t));
    for (int i=0; i<N; i++) {
        int k=i*4;
        float m=ramp(.03f,.75f,frames.mask[k]/255.f);
        float edge=frames.edge[i];
        float hole=ramp(edge-.08f,edge+.08f,t);
        float ink=m*ramp(.07f,.32f+edge*.22f,t);
        float keep=(1-fade)*(1-m)+m*(1-hole);
        float v=pulse*frames.vignette[i];
        float luma=.3f*frames.live[k]+.6f*frames.live[k+1]+.1f*frames.live[k+2];
        for (int c=0;c<3;c++) {
            float src=frames.live[k+c];
            float fg=(src+(luma-src)*.65f*pulse)*(1-ink)+ink*(c==2?21:10);
            float value=(frames.room[k+c]*(1-keep)+keep*fg)*(1-v)+v*(c==0?84:14);
            frames.out[k+c]=(byte)__builtin_fminf(255.f,__builtin_fmaxf(0.f,value));
        }
        frames.out[k+3]=255;
    }
}
