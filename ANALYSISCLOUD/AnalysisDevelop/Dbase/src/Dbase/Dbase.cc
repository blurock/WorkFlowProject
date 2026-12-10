/*  FILE     Dbase.cc
**  PACKAGE  Dbase
**  AUTHOR   Edward S. Blurock
**
**  CONTENT
**    Exported functions for the "Dbase" package.
**    Workspace-only implementation:
**      - All data lives in the workspace .save Instances & Attributes.
**      - No external libgdbm (.dbf), flat-file DB, or Firestore analysis_db IPC.
**      - ElementExists / FetchElement resolve against the registered workspace
**        Instances resolver and emit [WorkspaceError] if an element is missing.
**
**  COPYRIGHT (C) 1997 Edward S. Blurock
*/

/*I  . . . INCLUDES  . . . . . . . . . . . . . . . . . . . . . . . . . . . . 
*/
// clang-format off
#include "CoreDataObjects.hh"
#include "Dbase.hh"
// clang-format on

#include <string>

namespace {

static void *gWorkspaceResolverCtx = NULL;
static WorkspaceElementExistsFn gWorkspaceExistsFn = NULL;
static WorkspaceElementFetchFn gWorkspaceFetchFn = NULL;

static std::string ToStdString(const String& s)
{
  const char *c = s.c_str();
  return c ? std::string(c) : std::string();
}

} // anonymous namespace

void BaseDataDataBaseInformation::SetWorkspaceResolver(
    void *ctx,
    WorkspaceElementExistsFn existsFn,
    WorkspaceElementFetchFn fetchFn)
{
  gWorkspaceResolverCtx = ctx;
  gWorkspaceExistsFn = existsFn;
  gWorkspaceFetchFn = fetchFn;
}

/*S BaseDataDataBaseInformation
 */ 
/*F BaseDataDataBaseInformation()  . . . . . . . . . . . . . . . . . . . empty constructor
**
**  DESCRIPTION
**    
**  REMARKS
**
*/
BaseDataDataBaseInformation::BaseDataDataBaseInformation()
  : IsOpen(false),
    UseIpc(false),
    DataType(0)
{
  Identification = DBASE_INFO_ID;
  NameTag = DBASE_INFO_NAME;
  SetType(Identification);
  String name("Object.");
  name.AppendToEnd(NameTag);
  EncodeDecodeClass = name;
  FileName = NULL;
} 
/*F BaseDataDataBaseInformation(data)  . . . . . . . . . . . . . . . . .  copy constructor
**
**  DESCRIPTION
**    data: data to be copied
**
**  REMARKS
**
*/
BaseDataDataBaseInformation::BaseDataDataBaseInformation(const BaseDataDataBaseInformation& data)
  : BaseDataObject(data),
    RootName(data.RootName),
    IsOpen(false),
    UseIpc(false),
    DbDirectory(data.DbDirectory),
    DataType(data.DataType)
{
  FileName = NULL;
}
 
/*F BaseDataDataBaseInformation(datatype,name)  . BaseDataDataBaseInformation
**
**  DESCRIPTION
**    datatype: The data type of the database element
**    name: The root name of the database file
**
**  REMARKS
**
*/
BaseDataDataBaseInformation::BaseDataDataBaseInformation(unsigned int datatype, String& name)
  : RootName(name),
    IsOpen(false),
    UseIpc(false),
    DataType(datatype)
{  
  FileName = NULL;
}
/*F Read(in,objc) . . . . . . . . . . . . . . . . . .  Read in BaseDataDataBaseInformation
**
**  DESCRIPTION
**    in: The input stream
**    objc: The class definition
**
**  REMARKS
**
*/
bool BaseDataDataBaseInformation::Read(istream& in, DataObjectClass* objc)
{
  StreamObjectInput str(in,' ');
  NameTag = str.ReadNext();
  return Read(in,objc,NameTag);
}
/*F Read(in,objc,name)  . . . . . . . . . . . . . . .  Read in BaseDataDataBaseInformation
**
**  DESCRIPTION
**    in: The input stream
**    objc: The class definition
**    name: The name of the object (already assigned)
**
**  REMARKS
**
*/
bool BaseDataDataBaseInformation::Read(istream& in, DataObjectClass* objc, const String& name)
{
  DataDataBaseInformationClass *databaseclass = (DataDataBaseInformationClass *) objc;
  DataSetOfObjectsClass *classes = databaseclass->PointerToAllowedClasses();

  bool result = BaseDataObject::Read(in,objc,name);
  StreamObjectInput str(in,' ');
  RootName = str.ReadNext();
  String datatypeS = str.ReadNext();
  if(classes->IsInList(datatypeS))
    {
      DataObjectClass *objclass = classes->GetObjectClass(datatypeS);
      DataType = objclass->Identification;
    }
  else
    {
      cerr << "Data type not found in list of classes: '" << datatypeS << "'" << endl;
      result = false;
    }

  return result;
}
 
/*F out1 = print(out) . . . . . . . . . . . . . . . . . . . .  BaseDataDataBaseInformation
**
**  DESCRIPTION
**    out,out1: The output buffer
**
**  REMARKS
**
*/
ostream& BaseDataDataBaseInformation::print(ostream& out) const
{
  BaseDataObject::print(out);
  out << "File root: " << RootName;
  out << "for data of type: " << DataType << endl;
  return out;
}
/*F obj = Clone() . . . . . . . . . . . . . . . . . . . . . . .BaseDataDataBaseInformation
**
**  DESCRIPTION
**    obj: The copy
**
**  REMARKS
**
*/
Identify * BaseDataDataBaseInformation::Clone()
{
  BaseDataDataBaseInformation *obj = new BaseDataDataBaseInformation(*this);
  return obj;
}
 
/*F CopyClone(obj)  . . . . . . . . . . . . . . . . . . . . . .BaseDataDataBaseInformation
**
**  DESCRIPTION
**    obj: The object to be copied
**
**  REMARKS
**
*/
void BaseDataDataBaseInformation::CopyClone(Identify * obj)
{
  BaseDataDataBaseInformation *objfull = (BaseDataDataBaseInformation *) obj;
  *this = *objfull;
}
 
/*F ans = EncodeThis(buffer)  . . . . . . . . . . . . . . . .  BaseDataDataBaseInformation
**
**  DESCRIPTION
**    buffer: The buffer
**    ans: True if successful
**
**  REMARKS
**
*/
bool BaseDataDataBaseInformation::EncodeThis(CommBuffer& buffer)
{
  bool result = BaseDataObject::EncodeThis(buffer);
  result = result && Encode(buffer,RootName);
  result = result && Encode(buffer,DataType);
  return result;
}
/*F ans = DecodeThis(buffer)  . . . . . . . . . . . . . . . .  BaseDataDataBaseInformation
**
**  DESCRIPTION
**    buffer: The buffer
**    ans: True if successful
**
**  REMARKS
**
*/
bool BaseDataDataBaseInformation::DecodeThis(CommBuffer& buffer)
{
  bool result = BaseDataObject::DecodeThis(buffer);
  result = result && Decode(buffer,RootName);
  result = result && Decode(buffer,DataType);
  IsOpen = false;
  UseIpc = false;
  return result;
}
/*F OpenUpDataBase()  . . . . . . . . . . . . . . . . . . . . . . . . .  open
**
**  DESCRIPTION
**    Open the database in Firebase IPC mode (when ANALYSIS_ORCHESTRATOR_PORT
**    is set) or standalone flat-file mode (<dir>/<RootName>/).
**
**  REMARKS
**
*/
void BaseDataDataBaseInformation::OpenUpDataBase(DataDataBaseInformationClass *dbaseclass)
{
  if(FileName != NULL)
    {
      delete FileName;
      FileName = NULL;
    }
  DbDirectory = dbaseclass->getDirectory();
  FileName = new DataBaseFileName(DbDirectory, RootName);
  UseIpc = false;
  IsOpen = true;
} 
/*F ans = StoreElement(ekey,eelement,flag)  . . . . . . . . . from CommBuffer
**
**  DESCRIPTION
**    Workspace-only mode: objects live directly inside workspace .save
**    Instances & Attributes, so external database writes are a no-op.
**
*/
bool BaseDataDataBaseInformation::StoreElement(CommBuffer& ekey,
					       CommBuffer& eelement,
					       const int flag)
{
  (void)ekey;
  (void)eelement;
  (void)flag;
  return IsOpen;
}
/*F ans = StoreElement(element,flag)  . . . . . . . . . . . . . . . . . store
**
**  DESCRIPTION
**    Workspace-only mode: objects live directly inside workspace .save
**    Instances & Attributes, so external database writes are a no-op.
**
*/
bool BaseDataDataBaseInformation::StoreElement(BaseDataObject *element,
					       const int flag)
{
  (void)flag;
  if(element == NULL) return false;
  if(DataType != element->GetType())
    {
      cerr << "Element: '" << element->NameTag << "' is of type: ";
      cerr << element->GetType() << " and not of expected type for database: ";
      cerr << DataType << endl;
      return false;
    }
  return IsOpen;
}
/*F ans = StoreElement(element) . . . . . . . . . . . . . . . . . . . . store
**
**  DESCRIPTION
**    element: The database element
**    ans: true if successful
**
*/
bool BaseDataDataBaseInformation::StoreElement(BaseDataObject *element)
{
  return StoreElement(element,DBASE_STORE_REPLACE);
}
/*F ans = FetchElement(key,databaseclass,element) . . . . . . . . . . . fetch
**
**  DESCRIPTION
**    Workspace-only lookup: resolves the requested element from workspace .save
**    Instances via the registered workspace resolver. Emits a clear
**    [WorkspaceError] message and returns false if the element does not exist.
**
*/
bool BaseDataDataBaseInformation::FetchElement(String& key,
					       DataDataBaseInformationClass *databaseclass,
					       BaseDataObject *& element)
{
  (void)databaseclass;
  if(gWorkspaceFetchFn != NULL)
    {
      if(gWorkspaceFetchFn(gWorkspaceResolverCtx, RootName, DataType, key, element))
        {
          return true;
        }
    }
  cerr << "[WorkspaceError] Element '" << ToStdString(key) << "' ("
       << ToStdString(RootName)
       << ") does not exist in workspace .save Instances. Transfer it from REACT or Read it into the workspace first."
       << endl;
  return false;
}
/*F ans = ElementExists(key) . . . . . . . . . . . . . . . . . . . . . exists
**
**  DESCRIPTION
**    Workspace-only check: returns true iff the element exists in workspace
**    .save Instances via the registered workspace resolver.
**
*/
bool BaseDataDataBaseInformation::ElementExists(String& key)
{
  if(gWorkspaceExistsFn != NULL)
    {
      return gWorkspaceExistsFn(gWorkspaceResolverCtx, RootName, DataType, key);
    }
  return false;
}
 
/*F elementclass = getDataElementClass(cls) . . . BaseDataDataBaseInformation
**
**  DESCRIPTION
**    cls: The class associated with the database
**    elementclass: The class of the element stored in the database
**
**  REMARKS
**
*/
DataObjectClass *BaseDataDataBaseInformation::getDataElementClass(DataDataBaseInformationClass *cls)
{
  return cls->PointerToAllowedClasses()->GetObjectClass(DataType);
}
/*S DataDataBaseInformationClass
 */
/*F DataDataBaseInformationClass() . . . . . . . . . . . . . . . . . . . empty constructor
**
**  DESCRIPTION
**
**  REMARKS
**
*/
DataDataBaseInformationClass::DataDataBaseInformationClass()
{
  Identification = DBASE_INFO_ID;
  NameTag = DBASE_INFO_NAME;
  SubClass = "Object";
  EncodeDecodeClass = NameTag;
} 
/*F DataDataBaseInformationClass(data) . . . . . . . . . . . . . . . . .  copy constructor
**
**  DESCRIPTION
**     data: The class to be copied
**
**  REMARKS
**
*/
DataDataBaseInformationClass::DataDataBaseInformationClass(const DataDataBaseInformationClass& data)
  : DataObjectClass(data),
    Permissions(data.Permissions),
    Mode(data.Mode),
    Directory(data.Directory)
{
}
/*F DataDataBaseInformationClass(id,name,descr)  . . . . . . . . . . . . . . . constructor
**
**  DESCRIPTION
**    id: The ID of the object class
**    name: The name of the object class
**    descr: A text description of the object
**
**
**  REMARKS
**
*/
DataDataBaseInformationClass::DataDataBaseInformationClass(const int id, 
				 const String& name,
				 const String& descr)
  : DataObjectClass(id,name,descr)
{
  SubClass = "Object";
  EncodeDecodeClass = DBASE_INFO_NAME;
}
/*F out1 = print(out) . . . . . . . . . . . . . . . . . . . . DataDataBaseInformationClass
**
**  DESCRIPTION
**    out1,out: The output buffer
**
**  REMARKS
**
*/
ostream& DataDataBaseInformationClass::print(ostream& out) const
{
  DataObjectClass::print(out);
  out << "File Directory: " << Directory << "  ";
  out << "(" << Permissions << "," << Mode << ")" << endl;
  return out;
}
 
/*F in1 = Read(in)  . . . . . . . . . . . . . . . . . . . . . DataDataBaseInformationClass
**
**  DESCRIPTION
**    in,in1: The input buffer
**
**  REMARKS
**
*/
bool DataDataBaseInformationClass::Read(istream& in, DataSetOfObjectsClass &set)
{
  bool result = DataObjectClass::Read(in,set);

  StreamObjectInput str(in,' ');
  Directory = str.ReadNext();
  String PermissionsS = str.ReadNext();
  String ModeS = str.ReadNext();

  Permissions = PermissionsS.ToInteger();
  Mode = ModeS.ToInteger();

  return result;
}
/*F CopyClone(objc) . . . . . . . . . . . . . . . . . . . . . DataDataBaseInformationClass
**
**  DESCRIPTION
**    objc: The class to be copied
**
**  REMARKS
**
*/
void DataDataBaseInformationClass::CopyClone(Identify *  objc)
{
  DataDataBaseInformationClass *objcfull = (DataDataBaseInformationClass *) objc;
  *this = *objcfull;
}
/*F objc = Clone()  . . . . . . . . . . . . . . . . . . . . . DataDataBaseInformationClass
**
**  DESCRIPTION
**    objc: The object class that was created
**
**  REMARKS
**
*/
Identify * DataDataBaseInformationClass::Clone()
{
  DataDataBaseInformationClass* id = new DataDataBaseInformationClass(*this);
  return (Identify *) id;
}
/*F ans = EncodeThis(buffer)  . . . . . . . . . . . . . . . . DataDataBaseInformationClass
**
**  DESCRIPTION
**    buffer: The buffer
**    ans: true if successful
**
**  REMARKS
**
*/
bool DataDataBaseInformationClass::EncodeThis(CommBuffer& buffer)
{
  bool result = DataObjectClass::EncodeThis(buffer);
  result = result && Encode(buffer,Permissions);
  result = result && Encode(buffer,Mode);
  result = result && Encode(buffer,Directory);
  return result;
}
/*F ans = DecodeThis(buffer)  . . . . . . . . . . . . . . . . DataDataBaseInformationClass
**
**  DESCRIPTION
**    buffer: The buffer
**    ans: true if successful
**
**  REMARKS
**
*/
bool DataDataBaseInformationClass::DecodeThis(CommBuffer& buffer)
{
  bool result = DataObjectClass::DecodeThis(buffer);
  result = result && Decode(buffer,Permissions);
  result = result && Decode(buffer,Mode);
  result = result && Decode(buffer,Directory);
  return result;
}
/*F obj = BaseDataObjectExample() . . . . . . . . . . . . .  create an object
**
**  DESCRIPTION
**    obj: The created object
**
**  REMARKS
**
*/
BaseDataObject * DataDataBaseInformationClass::BaseDataObjectExample()
{ 
  BaseDataObject *obj = new BaseDataDataBaseInformation();
  obj->SetType(Identification);
  return obj;
}
/*F ans = TopDecode(buffer,obj) . . . . . . . . . . . . . . . DataDataBaseInformationClass
**
**  DESCRIPTION
**    buffer: The buffer 
**    obj: The object
**    ans: True if successful
**
**  REMARKS
**
*/
bool TopDecode(CommBuffer& buffer, DataDataBaseInformationClass*& obj)
     {
     obj = new DataDataBaseInformationClass;
     return obj->DecodeThis(buffer);
     }
/*F ans = TopDecode(buffer,obj) . . . . . . . . . . . . . . . BaseDataDataBaseInformation
**
**  DESCRIPTION
**    buffer: The buffer 
**    obj: The object
**    ans: True if successful
**
**  REMARKS
**
*/
bool TopDecode(CommBuffer& buffer, BaseDataDataBaseInformation*& obj)
     {
     obj = new BaseDataDataBaseInformation;
     return obj->DecodeThis(buffer);
     }
 
/*F dir = getDirectory()  . . . . . . . . . . .  DataDataBaseInformationClass
**
**  DESCRIPTION
**    dir: The directory of the database
**
**  REMARKS
**
*/
String& DataDataBaseInformationClass::getDirectory()
{
  return Directory;
}
/*F permissions = getPermissions()
**
**  DESCRIPTION
**    permissions: The permissions on the database file
**
**  REMARKS
**
*/
unsigned int DataDataBaseInformationClass::getPermissions()
{
  return Permissions;
}
 
/*F mode = getMode()
**
**  DESCRIPTION
**    mode: The database mode
**
**  REMARKS
**
*/
unsigned int DataDataBaseInformationClass::getMode()
{
  return Mode;
}
 
/*F classes = PointerToAllowedClasses() DataDataBaseInformationClass
**
**  DESCRIPTION
**    classes: The allowed classes
**
**  REMARKS
**
*/
DataSetOfObjectsClass *DataDataBaseInformationClass::PointerToAllowedClasses()
{
  return StandardAllowedClasses;
}
/*S
 */
/*S Utilities
 */
/*F InitialSetOfDBaseEncodeDecodeRoutines()
**
**  DESCRIPTION
**    
**  REMARKS
**
*/
extern void InitialSetOfDBaseEncodeDecodeRoutines()
{
  EncodeDecodeRegisterClass(DataDataBaseInformationClass,BaseDataDataBaseInformation,DBASE_INFO_NAME);
}
 
/*F AddDBaseClasses(set)
**
**  DESCRIPTION
**    set: The set of classes
**
**  REMARKS
**
*/
extern void AddDBaseClasses(DataSetOfObjectsClass& set)
{
  String dbdescr("The Class");
  DataDataBaseInformationClass dbclass(DBASE_INFO_ID,DBASE_INFO_NAME,dbdescr);
  set.AddObjectClass(dbclass);
}
