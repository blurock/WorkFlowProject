/*  FILE     Dbase.cc
**  PACKAGE  Dbase
**  AUTHOR   Edward S. Blurock
**
**  CONTENT
**    Exported functions for the "Dbase" package.
**    Zero-GDBM implementation supporting:
**      1) Firebase (Firestore + GCS overflow) via loopback HTTP IPC to
**         ANALYSISCLOUD/orchestrator when ANALYSIS_ORCHESTRATOR_PORT is set.
**      2) Standalone local flat-file store (<dir>/<RootName>/<safeKey>.bin)
**         when running in a terminal without the Orchestrator.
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
#include <vector>
#include <sstream>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <cerrno>
#include <stdint.h>
#include <sys/stat.h>
#include <sys/types.h>
#include <sys/socket.h>
#include <netinet/in.h>
#include <arpa/inet.h>
#include <unistd.h>

namespace {

static std::string ToStdString(const String& s)
{
  const char *c = s.c_str();
  return c ? std::string(c) : std::string();
}

static bool IsIpcEnabled()
{
  const char *port_env = getenv("ANALYSIS_ORCHESTRATOR_PORT");
  return (port_env != NULL && *port_env != '\0' && atoi(port_env) > 0);
}

static int GetIpcPort()
{
  const char *port_env = getenv("ANALYSIS_ORCHESTRATOR_PORT");
  if(port_env != NULL && *port_env != '\0')
    {
      int p = atoi(port_env);
      if(p > 0) return p;
    }
  return 8086;
}

static std::string GetIpcSecret()
{
  const char *s = getenv("ANALYSIS_IPC_SECRET");
  if(s == NULL || *s == '\0')
    s = getenv("REACT_IPC_SECRET");
  return (s != NULL) ? std::string(s) : std::string();
}

static std::string GetIpcUserUid()
{
  const char *u = getenv("ANALYSIS_USER_ID");
  if(u == NULL || *u == '\0')
    u = getenv("REACT_USER_ID");
  if(u == NULL || *u == '\0')
    u = getenv("REACT_USER_UID");
  return (u != NULL) ? std::string(u) : std::string();
}

static std::string GetIpcScope()
{
  const char *sc = getenv("ANALYSIS_DB_SCOPE");
  if(sc == NULL || *sc == '\0')
    return std::string("combined");
  return std::string(sc);
}

static std::string JsonEscape(const std::string& input)
{
  std::string out;
  out.reserve(input.size() + 8);
  for(size_t i = 0; i < input.size(); ++i)
    {
      unsigned char ch = static_cast<unsigned char>(input[i]);
      if(ch == '"') out += "\\\"";
      else if(ch == '\\') out += "\\\\";
      else if(ch == '\b') out += "\\b";
      else if(ch == '\f') out += "\\f";
      else if(ch == '\n') out += "\\n";
      else if(ch == '\r') out += "\\r";
      else if(ch == '\t') out += "\\t";
      else if(ch < 0x20)
        {
          char buf[8];
          snprintf(buf, sizeof(buf), "\\u%04x", static_cast<unsigned int>(ch));
          out += buf;
        }
      else
        {
          out.push_back(static_cast<char>(ch));
        }
    }
  return out;
}

static std::string Base64Encode(const unsigned char *data, size_t len)
{
  static const char table[] =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  std::string out;
  out.reserve(((len + 2) / 3) * 4);
  size_t i = 0;
  while(i + 2 < len)
    {
      unsigned int n = (static_cast<unsigned int>(data[i]) << 16) |
                       (static_cast<unsigned int>(data[i + 1]) << 8) |
                       static_cast<unsigned int>(data[i + 2]);
      out.push_back(table[(n >> 18) & 0x3F]);
      out.push_back(table[(n >> 12) & 0x3F]);
      out.push_back(table[(n >> 6) & 0x3F]);
      out.push_back(table[n & 0x3F]);
      i += 3;
    }
  if(i < len)
    {
      unsigned int n = static_cast<unsigned int>(data[i]) << 16;
      if(i + 1 < len)
        n |= static_cast<unsigned int>(data[i + 1]) << 8;
      out.push_back(table[(n >> 18) & 0x3F]);
      out.push_back(table[(n >> 12) & 0x3F]);
      out.push_back((i + 1 < len) ? table[(n >> 6) & 0x3F] : '=');
      out.push_back('=');
    }
  return out;
}

static int Base64CharVal(unsigned char c)
{
  if(c >= 'A' && c <= 'Z') return c - 'A';
  if(c >= 'a' && c <= 'z') return c - 'a' + 26;
  if(c >= '0' && c <= '9') return c - '0' + 52;
  if(c == '+') return 62;
  if(c == '/') return 63;
  return -1;
}

static bool Base64Decode(const std::string& input, std::vector<char>& out)
{
  out.clear();
  out.reserve((input.size() * 3) / 4);
  int val = 0;
  int valb = -8;
  for(size_t i = 0; i < input.size(); ++i)
    {
      unsigned char c = static_cast<unsigned char>(input[i]);
      if(c == '=' ) break;
      if(c == ' ' || c == '\r' || c == '\n' || c == '\t') continue;
      int d = Base64CharVal(c);
      if(d < 0) return false;
      val = (val << 6) + d;
      valb += 6;
      if(valb >= 0)
        {
          out.push_back(static_cast<char>((val >> valb) & 0xFF));
          valb -= 8;
        }
    }
  return true;
}

static bool PostJsonLoopback(const std::string& path,
                             const std::string& jsonBody,
                             int& httpStatus,
                             std::string& responseBody)
{
  httpStatus = 0;
  responseBody.clear();

  int port = GetIpcPort();
  std::string secret = GetIpcSecret();
  std::string uid = GetIpcUserUid();
  std::string scope = GetIpcScope();

  if(uid.empty())
    {
      cerr << "[AnalysisDB IPC Error] ANALYSIS_USER_ID / REACT_USER_ID env var is required when ANALYSIS_ORCHESTRATOR_PORT is set." << endl;
      return false;
    }

  int sockfd = socket(AF_INET, SOCK_STREAM, 0);
  if(sockfd < 0)
    {
      cerr << "[AnalysisDB IPC Error] socket() failed: " << strerror(errno) << endl;
      return false;
    }

  struct sockaddr_in servaddr;
  memset(&servaddr, 0, sizeof(servaddr));
  servaddr.sin_family = AF_INET;
  servaddr.sin_port = htons(static_cast<uint16_t>(port));
  servaddr.sin_addr.s_addr = inet_addr("127.0.0.1");

  if(connect(sockfd, reinterpret_cast<struct sockaddr *>(&servaddr), sizeof(servaddr)) < 0)
    {
      cerr << "[AnalysisDB IPC Error] Could not connect to 127.0.0.1:" << port
           << " (" << strerror(errno) << ")" << endl;
      close(sockfd);
      return false;
    }

  std::ostringstream hdr;
  hdr << "POST " << path << " HTTP/1.1\r\n"
      << "Host: 127.0.0.1:" << port << "\r\n"
      << "Content-Type: application/json\r\n"
      << "X-React-Internal-Secret: " << secret << "\r\n"
      << "X-React-User-Uid: " << uid << "\r\n"
      << "X-Analysis-Db-Scope: " << scope << "\r\n"
      << "Content-Length: " << jsonBody.size() << "\r\n"
      << "Connection: close\r\n\r\n";

  std::string headerStr = hdr.str();
  const char *p = headerStr.data();
  size_t rem = headerStr.size();
  while(rem > 0)
    {
      ssize_t nw = write(sockfd, p, rem);
      if(nw <= 0)
        {
          cerr << "[AnalysisDB IPC Error] Failed writing HTTP headers" << endl;
          close(sockfd);
          return false;
        }
      p += nw;
      rem -= static_cast<size_t>(nw);
    }

  p = jsonBody.data();
  rem = jsonBody.size();
  while(rem > 0)
    {
      ssize_t nw = write(sockfd, p, rem);
      if(nw <= 0)
        {
          cerr << "[AnalysisDB IPC Error] Failed writing HTTP body" << endl;
          close(sockfd);
          return false;
        }
      p += nw;
      rem -= static_cast<size_t>(nw);
    }

  std::string rawResp;
  char buf[8192];
  ssize_t nr;
  while((nr = read(sockfd, buf, sizeof(buf))) > 0)
    {
      rawResp.append(buf, static_cast<size_t>(nr));
    }
  close(sockfd);

  size_t sep = rawResp.find("\r\n\r\n");
  if(sep == std::string::npos)
    {
      cerr << "[AnalysisDB IPC Error] Malformed HTTP response from orchestrator" << endl;
      return false;
    }

  std::string statusLine = rawResp.substr(0, rawResp.find("\r\n"));
  size_t sp1 = statusLine.find(' ');
  if(sp1 != std::string::npos)
    {
      httpStatus = atoi(statusLine.c_str() + sp1 + 1);
    }
  responseBody = rawResp.substr(sep + 4);
  return true;
}

static bool ExtractJsonBool(const std::string& json, const std::string& field, bool& value)
{
  std::string needle = "\"" + field + "\"";
  size_t pos = json.find(needle);
  if(pos == std::string::npos) return false;
  pos = json.find(':', pos + needle.size());
  if(pos == std::string::npos) return false;
  pos++;
  while(pos < json.size() && (json[pos] == ' ' || json[pos] == '\t' || json[pos] == '\n' || json[pos] == '\r'))
    pos++;
  if(json.compare(pos, 4, "true") == 0)
    {
      value = true;
      return true;
    }
  if(json.compare(pos, 5, "false") == 0)
    {
      value = false;
      return true;
    }
  return false;
}

static bool ExtractJsonString(const std::string& json, const std::string& field, std::string& value)
{
  std::string needle = "\"" + field + "\"";
  size_t pos = json.find(needle);
  if(pos == std::string::npos) return false;
  pos = json.find(':', pos + needle.size());
  if(pos == std::string::npos) return false;
  pos++;
  while(pos < json.size() && (json[pos] == ' ' || json[pos] == '\t' || json[pos] == '\n' || json[pos] == '\r'))
    pos++;
  if(pos >= json.size() || json[pos] != '"') return false;
  pos++;
  value.clear();
  while(pos < json.size())
    {
      char c = json[pos++];
      if(c == '"') return true;
      if(c == '\\' && pos < json.size())
        {
          char next = json[pos++];
          if(next == '"' || next == '\\' || next == '/') value.push_back(next);
          else if(next == 'n') value.push_back('\n');
          else if(next == 'r') value.push_back('\r');
          else if(next == 't') value.push_back('\t');
          else value.push_back(next);
        }
      else
        {
          value.push_back(c);
        }
    }
  return false;
}

// Standalone flat-file fallback helpers (zero gdbm dependency)
static bool EnsureDirRecursive(const std::string& dirPath)
{
  if(dirPath.empty()) return false;
  std::string current;
  size_t pos = 0;
  if(dirPath[0] == '/')
    {
      current = "/";
      pos = 1;
    }
  while(pos <= dirPath.size())
    {
      size_t slash = dirPath.find('/', pos);
      std::string part = (slash == std::string::npos)
                           ? dirPath.substr(pos)
                           : dirPath.substr(pos, slash - pos);
      if(!part.empty())
        {
          if(!current.empty() && current[current.size() - 1] != '/')
            current += "/";
          current += part;
          if(current != "." && current != "..")
            {
              struct stat st;
              if(stat(current.c_str(), &st) != 0)
                {
                  if(mkdir(current.c_str(), 0775) != 0 && errno != EEXIST)
                    return false;
                }
            }
        }
      if(slash == std::string::npos) break;
      pos = slash + 1;
    }
  return true;
}

static std::string EncodeSafeFileKey(const std::string& key)
{
  std::string out;
  out.reserve(key.size() + 8);
  for(size_t i = 0; i < key.size(); ++i)
    {
      unsigned char c = static_cast<unsigned char>(key[i]);
      if((c >= 'A' && c <= 'Z') ||
         (c >= 'a' && c <= 'z') ||
         (c >= '0' && c <= '9') ||
         c == '-' || c == '_' || c == '.')
        {
          out.push_back(static_cast<char>(c));
        }
      else
        {
          char hex[4];
          snprintf(hex, sizeof(hex), "%%%02X", static_cast<unsigned int>(c));
          out += hex;
        }
    }
  if(out.empty() || out == "." || out == "..")
    out = "_empty_";
  return out;
}

static std::string BuildFlatFilePath(const std::string& baseDir,
                                     const std::string& rootName,
                                     const std::string& key)
{
  std::string dir = baseDir.empty() ? std::string("./data/DB") : baseDir;
  return dir + "/" + EncodeSafeFileKey(rootName) + "/" + EncodeSafeFileKey(key) + ".bin";
}

static bool FileExistsPath(const std::string& filePath)
{
  struct stat st;
  return (stat(filePath.c_str(), &st) == 0 && S_ISREG(st.st_mode));
}

} // anonymous namespace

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

  std::string rootStr = ToStdString(RootName);
  std::string dirStr = ToStdString(DbDirectory);

  if(IsIpcEnabled())
    {
      UseIpc = true;
      std::ostringstream body;
      body << "{\"dbRoot\":\"" << JsonEscape(rootStr) << "\"}";
      int status = 0;
      std::string resp;
      bool ok = PostJsonLoopback("/api/analysis-db/open", body.str(), status, resp);
      if(ok && status >= 200 && status < 300)
        {
          IsOpen = true;
        }
      else
        {
          IsOpen = false;
          cout << "Error in opening DataBase (Firebase IPC): " << rootStr
               << " (HTTP " << status << ")\n";
        }
    }
  else
    {
      UseIpc = false;
      std::string dbFolder = (dirStr.empty() ? std::string("./data/DB") : dirStr)
                             + "/" + EncodeSafeFileKey(rootStr);
      if(EnsureDirRecursive(dbFolder))
        {
          IsOpen = true;
        }
      else
        {
          IsOpen = false;
          cout << "Error in opening DataBase (local dir): " << dbFolder << "\n";
        }
    }
} 
/*F ans = StoreElement(ekey,eelement,flag)  . . . . . . . . . from CommBuffer
**
**  DESCRIPTION
**    ekey: The encoded String key
**    eelement: The element to be written
**    flag: DBASE_STORE_REPLACE or DBASE_STORE_INSERT
**    ans: true if successful
**
**  REMARKS
**
*/
bool BaseDataDataBaseInformation::StoreElement(CommBuffer& ekey,
					       CommBuffer& eelement,
					       const int flag)
{
  if(!IsOpen) return false;

  CommBuffer keyReader(ekey.GetBuffer(), static_cast<int>(ekey.GetBufferSize()));
  String keyName;
  if(!Decode(keyReader, keyName))
    {
      cerr << "Error decoding key buffer in StoreElement" << endl;
      return false;
    }

  std::string rootStr = ToStdString(RootName);
  std::string keyStr = ToStdString(keyName);
  const unsigned char *bufPtr = reinterpret_cast<const unsigned char *>(eelement.GetBuffer());
  size_t bufSize = static_cast<size_t>(eelement.GetBufferSize());

  if(UseIpc)
    {
      std::string b64 = Base64Encode(bufPtr, bufSize);
      std::ostringstream body;
      body << "{\"dbRoot\":\"" << JsonEscape(rootStr) << "\","
           << "\"key\":\"" << JsonEscape(keyStr) << "\","
           << "\"dataType\":" << DataType << ","
           << "\"mode\":\"" << (flag == DBASE_STORE_INSERT ? "insert" : "replace") << "\","
           << "\"payloadBase64\":\"" << b64 << "\"}";

      int status = 0;
      std::string resp;
      if(!PostJsonLoopback("/api/analysis-db/store", body.str(), status, resp) ||
         status < 200 || status >= 300)
        {
          cerr << "Error in Firebase IPC store for '" << rootStr << "/" << keyStr
               << "' (HTTP " << status << ")" << endl;
          return false;
        }
      bool storedOk = true;
      ExtractJsonBool(resp, "ok", storedOk);
      return storedOk;
    }
  else
    {
      std::string dirStr = ToStdString(DbDirectory);
      std::string filePath = BuildFlatFilePath(dirStr, rootStr, keyStr);
      if(flag == DBASE_STORE_INSERT && FileExistsPath(filePath))
        {
          return false;
        }
      std::string tmpPath = filePath + ".tmp";
      FILE *fp = fopen(tmpPath.c_str(), "wb");
      if(fp == NULL)
        {
          cerr << "Error opening local DB file for write: " << filePath << endl;
          return false;
        }
      bool writeOk = true;
      if(bufSize > 0)
        {
          size_t nw = fwrite(bufPtr, 1, bufSize, fp);
          if(nw != bufSize) writeOk = false;
        }
      if(fclose(fp) != 0) writeOk = false;
      if(!writeOk)
        {
          remove(tmpPath.c_str());
          cerr << "Error writing local DB file: " << filePath << endl;
          return false;
        }
      if(rename(tmpPath.c_str(), filePath.c_str()) != 0)
        {
          remove(tmpPath.c_str());
          cerr << "Error committing local DB file: " << filePath << endl;
          return false;
        }
      return true;
    }
}
/*F ans = StoreElement(element,flag)  . . . . . . . . . . . . . . . . . store
**
**  DESCRIPTION
**    element: The database element
**    flag: DBASE_STORE_REPLACE or DBASE_STORE_INSERT
**    ans: true if successful
**
**  REMARKS
**
*/
bool BaseDataDataBaseInformation::StoreElement(BaseDataObject *element,
					       const int flag)
{
  bool result = true;
  CommBuffer ekey(COMM_BUFF_ENCODE);
  CommBuffer eelement(COMM_BUFF_ENCODE);

  if(DataType == element->GetType())
    {
      Encode(ekey,element->NameTag);
      element->EncodeThis(eelement);
      result = StoreElement(ekey,eelement,flag);
    }
  else
    {
      cerr << "Element: '" << element->NameTag << "' is of type: ";
      cerr << element->GetType() << " and not of expected type for database: ";
      cerr << DataType << endl;
      result = false;
    }
  return result;
}
/*F ans = StoreElement(element) . . . . . . . . . . . . . . . . . . . . store
**
**  DESCRIPTION
**    element: The database element
**    ans: true if successful
**
**    Default store mode is DBASE_STORE_REPLACE.
**
**  REMARKS
**
*/
bool BaseDataDataBaseInformation::StoreElement(BaseDataObject *element)
{
  return StoreElement(element,DBASE_STORE_REPLACE);
}
/*F ans = FetchElement(key,databaseclass,element) . . . . . . . . . . . fetch
**
**  DESCRIPTION
**    key: The keyword
**    databaseclass: Database class metadata
**    element: where the element will be put
**    ans: true if successful
**
**  REMARKS
**
*/
bool BaseDataDataBaseInformation::FetchElement(String& key,
					       DataDataBaseInformationClass *databaseclass,
					       BaseDataObject *& element)
{
  bool ret = false;
  if(!IsOpen) return false;

  DataObjectClass *objclass = databaseclass->PointerToAllowedClasses()->GetObjectClass(DataType);
  element = objclass->BaseDataObjectExample();

  std::string rootStr = ToStdString(RootName);
  std::string keyStr = ToStdString(key);
  std::vector<char> rawBytes;

  if(UseIpc)
    {
      std::ostringstream body;
      body << "{\"dbRoot\":\"" << JsonEscape(rootStr) << "\","
           << "\"key\":\"" << JsonEscape(keyStr) << "\"}";
      int status = 0;
      std::string resp;
      if(!PostJsonLoopback("/api/analysis-db/fetch", body.str(), status, resp) ||
         status < 200 || status >= 300)
        {
          return false;
        }
      bool found = false;
      if(!ExtractJsonBool(resp, "found", found) || !found)
        {
          return false;
        }
      std::string b64;
      if(!ExtractJsonString(resp, "payloadBase64", b64))
        {
          return false;
        }
      if(!Base64Decode(b64, rawBytes))
        {
          cerr << "Error decoding Base64 payload for '" << rootStr << "/" << keyStr << "'" << endl;
          return false;
        }
    }
  else
    {
      std::string dirStr = ToStdString(DbDirectory);
      std::string filePath = BuildFlatFilePath(dirStr, rootStr, keyStr);
      FILE *fp = fopen(filePath.c_str(), "rb");
      if(fp == NULL) return false;
      if(fseek(fp, 0, SEEK_END) != 0)
        {
          fclose(fp);
          return false;
        }
      long sz = ftell(fp);
      if(sz < 0 || fseek(fp, 0, SEEK_SET) != 0)
        {
          fclose(fp);
          return false;
        }
      rawBytes.resize(static_cast<size_t>(sz));
      if(sz > 0)
        {
          size_t nr = fread(&rawBytes[0], 1, static_cast<size_t>(sz), fp);
          if(nr != static_cast<size_t>(sz))
            {
              fclose(fp);
              return false;
            }
        }
      fclose(fp);
    }

  if(!rawBytes.empty())
    {
      CommBuffer eelement(&rawBytes[0], static_cast<int>(rawBytes.size()));
      ret = element->DecodeThis(eelement);
    }
  return ret;
}
/*F ans = ElementExists(key) . . . . . . . . . . . . . . . . . . . . . exists
**
**  DESCRIPTION
**    key: The keyword
**    ans: true if element exists in database
**
**  REMARKS
**
*/
bool BaseDataDataBaseInformation::ElementExists(String& key)
{
  if(!IsOpen) return false;

  std::string rootStr = ToStdString(RootName);
  std::string keyStr = ToStdString(key);

  if(UseIpc)
    {
      std::ostringstream body;
      body << "{\"dbRoot\":\"" << JsonEscape(rootStr) << "\","
           << "\"key\":\"" << JsonEscape(keyStr) << "\"}";
      int status = 0;
      std::string resp;
      if(!PostJsonLoopback("/api/analysis-db/exists", body.str(), status, resp) ||
         status < 200 || status >= 300)
        {
          return false;
        }
      bool exists = false;
      ExtractJsonBool(resp, "exists", exists);
      return exists;
    }
  else
    {
      std::string dirStr = ToStdString(DbDirectory);
      std::string filePath = BuildFlatFilePath(dirStr, rootStr, keyStr);
      return FileExistsPath(filePath);
    }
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
