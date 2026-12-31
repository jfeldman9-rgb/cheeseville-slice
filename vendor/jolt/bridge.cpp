// Narrow bindings for the single-threaded JoltPhysics.js 1.1.2 web build.
// See build.sh. One JoltInterface per module, one reusable readback buffer.
// No native pointers or wrapper objects cross into the game.
#include <emscripten/emscripten.h>
#include "JoltJS.h"

namespace {
enum Layer : ObjectLayer { Floor, Street, Prop, Guided, Kick, Count };
JoltInterface *world;
BodyInterface *bodies;
float pose[13];
}

extern "C" {
EMSCRIPTEN_KEEPALIVE const float *start() {
    JoltSettings settings;
    settings.mMaxBodies = 256;
    settings.mMaxBodyPairs = 2048;
    settings.mMaxContactConstraints = 1024;
    settings.mTempAllocatorSize = 2 * 1024 * 1024;
    settings.mMaxWorkerThreads = 0;
    auto *layers = new BroadPhaseLayerInterfaceTable(Count, 2);
    for (ObjectLayer i = 0; i < Count; ++i)
        layers->MapObjectToBroadPhaseLayer(i, BroadPhaseLayer(i >= Prop ? 1 : 0));
    auto *pairs = new ObjectLayerPairFilterTable(Count);
    pairs->EnableCollision(Prop, Floor);
    pairs->EnableCollision(Prop, Street);
    pairs->EnableCollision(Prop, Prop);
    pairs->EnableCollision(Prop, Guided);
    // Guided wheels contact the scenery but can bowl through the crowd.
    // Catch and pickup rules stay in the deterministic street simulation.
    pairs->EnableCollision(Guided, Floor);
    pairs->EnableCollision(Guided, Street);
    pairs->EnableCollision(Kick, Floor);
    settings.mBroadPhaseLayerInterface = layers;
    settings.mObjectLayerPairFilter = pairs;
    settings.mObjectVsBroadPhaseLayerFilter = new ObjectVsBroadPhaseLayerFilterTable(*layers, 2, *pairs, Count);
    world = new JoltInterface(settings);
    world->GetPhysicsSystem()->SetGravity(Vec3(0, -18, 0));
    bodies = &world->GetPhysicsSystem()->GetBodyInterface();
    return pose;
}

EMSCRIPTEN_KEEPALIVE void finish() {
    delete world;
    world = nullptr;
    bodies = nullptr;
}

EMSCRIPTEN_KEEPALIVE void step(float dt) { world->Step(dt, 1); }
EMSCRIPTEN_KEEPALIVE size_t freeBytes() { return JoltInterface::sGetFreeMemory(); }

// Half extents. Cylinders use X as radius, Y as half height. Shape
// references are owned by BodyCreationSettings and then the Jolt body.
EMSCRIPTEN_KEEPALIVE uint32_t create(int kind, int layer, float x, float y, float z,
    float qx, float qy, float qz, float qw, float a, float b, float c,
    float mass, float friction, float bounce, float damping) {
    RefConst<Shape> shape;
    if (kind == 0) shape = new BoxShape(Vec3(a, b, c), .02f);
    else if (kind == 1) shape = new CylinderShape(b, a, .025f);
    else shape = new SphereShape(a);
    const bool moving = layer >= Prop;
    BodyCreationSettings s(shape, RVec3(x, y, z), Quat(qx, qy, qz, qw).Normalized(),
        moving ? EMotionType::Dynamic : EMotionType::Static, ObjectLayer(layer));
    s.mFriction = friction;
    s.mRestitution = bounce;
    if (moving) {
        s.mOverrideMassProperties = EOverrideMassProperties::CalculateInertia;
        s.mMassPropertiesOverride.mMass = mass;
        s.mAngularDamping = damping;
        s.mLinearDamping = damping * .5f;
    }
    return bodies->CreateAndAddBody(s, moving ? EActivation::Activate : EActivation::DontActivate).GetIndexAndSequenceNumber();
}

EMSCRIPTEN_KEEPALIVE void drop(uint32_t id) {
    bodies->RemoveBody(BodyID(id));
    bodies->DestroyBody(BodyID(id));
}

EMSCRIPTEN_KEEPALIVE void place(uint32_t id, float x, float y, float z, float qx, float qy, float qz, float qw) {
    bodies->SetPositionAndRotation(BodyID(id), RVec3(x, y, z), Quat(qx, qy, qz, qw).Normalized(), EActivation::DontActivate);
}

EMSCRIPTEN_KEEPALIVE void velocity(uint32_t id, float x, float y, float z, float wx, float wy, float wz) {
    bodies->SetLinearAndAngularVelocity(BodyID(id), Vec3(x, y, z), Vec3(wx, wy, wz));
}

EMSCRIPTEN_KEEPALIVE void impulse(uint32_t id, float x, float y, float z, float wx, float wy, float wz) {
    bodies->AddImpulse(BodyID(id), Vec3(x, y, z));
    bodies->AddAngularImpulse(BodyID(id), Vec3(wx, wy, wz));
}

EMSCRIPTEN_KEEPALIVE bool readBody(uint32_t id) {
    RVec3 p;
    Quat q;
    Vec3 v, w;
    bodies->GetPositionAndRotation(BodyID(id), p, q);
    bodies->GetLinearAndAngularVelocity(BodyID(id), v, w);
    for (int i = 0; i < 3; ++i) {
        pose[i] = p[i]; pose[3 + i] = q.GetXYZ()[i];
        pose[7 + i] = v[i]; pose[10 + i] = w[i];
    }
    pose[6] = q.GetW();
    return bodies->IsActive(BodyID(id));
}
}
